<?php

namespace App\Http\Controllers\Internal;

use App\Http\Controllers\Controller;
use App\Models\SubscriberAuthModel;
use App\Models\SubscriberChannelModel;
use App\Models\SubscribersModel;
use App\Services\BoothApiService;
use App\Services\UssdSignupSmsService;
use App\Services\UssdSubscriberService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;

class UssdController extends Controller
{
    public function __construct(
        private BoothApiService $booth,
        private UssdSubscriberService $subscribers,
        private UssdSignupSmsService $signupSms,
    ) {
    }

    public function lookup(Request $request): JsonResponse
    {
        $data = $request->validate([
            'msisdn' => ['required', 'string', 'max:20'],
        ]);

        $local = $this->subscribers->localMsisdn($data['msisdn']);

        if ($local === null) {
            return $this->error('INVALID_MSISDN', 'Enter a valid phone number.', 422);
        }

        $matchCount = SubscribersModel::where('phonenumber', $local)->count();
        $duplicateMatches = max(0, $matchCount - 1);
        $subscriber = $this->subscribers->resolve($local);

        if (!$subscriber) {
            $this->signupSms->notify($local, UssdSignupSmsService::REASON_NOT_REGISTERED);

            return response()->json([
                'status' => true,
                'data' => [
                    'registered' => false,
                    'subscriber' => null,
                    'accounts' => [],
                    'duplicateMatches' => $duplicateMatches,
                ],
            ]);
        }

        $accounts = $this->subscribers->accountSummaries($subscriber);
        $active = $this->subscribers->isActive($subscriber);

        if (!$active) {
            $this->signupSms->notify($local, UssdSignupSmsService::REASON_INACTIVE);
        } elseif ($accounts->isEmpty()) {
            $this->signupSms->notify($local, UssdSignupSmsService::REASON_NO_NUMBER);
        }

        return response()->json([
            'status' => true,
            'data' => [
                'registered' => true,
                'subscriber' => [
                    'subscriberid' => $subscriber->subscriberid,
                    'fullname' => $subscriber->fullname,
                    'status' => $this->subscribers->status($subscriber),
                    'defaultAuthusername' => $subscriber->authusername,
                ],
                'accounts' => $accounts,
                'duplicateMatches' => $duplicateMatches,
            ],
        ]);
    }

    public function accounts(Request $request): JsonResponse
    {
        $data = $request->validate([
            'msisdn' => ['required', 'string', 'max:20'],
            'withBalance' => ['sometimes', 'boolean'],
        ]);

        $local = $this->subscribers->localMsisdn($data['msisdn']);

        if ($local === null) {
            return $this->error('INVALID_MSISDN', 'Enter a valid phone number.', 422);
        }

        $subscriber = $this->subscribers->resolve($local);

        if (!$subscriber) {
            return $this->error('NOT_REGISTERED', 'This phone number is not registered.', 404);
        }

        $accounts = $this->subscribers->accountsFor($subscriber);
        $withBalance = $request->boolean('withBalance');
        $balances = $withBalance
            ? $this->booth->getBalances($accounts->pluck('authusername')->all())
            : [];

        $profiles = SubscriberChannelModel::where('subscriberid', $subscriber->subscriberid)
            ->get()
            ->keyBy('channel');

        $items = $accounts->map(function (SubscriberAuthModel $account) use ($subscriber, $withBalance, $balances, $profiles) {
            $channel = $account->channel ?: SubscriberChannelModel::MOBILE;
            $profile = $profiles->get($channel);

            $item = [
                'authusername' => $account->authusername,
                'channel' => $channel,
                'domain' => $profile?->domain,
                'isDefault' => $profile
                    ? (int) $profile->default_auth_id === (int) $account->id
                    : $account->authusername === $subscriber->authusername,
                'status' => $account->status ?: 'active',
            ];

            if ($withBalance) {
                $item['balance'] = $balances[$account->authusername] ?? null;
            }

            return $item;
        })->values();

        return response()->json([
            'status' => true,
            'data' => [
                'accounts' => $items,
            ],
        ]);
    }

    public function balance(Request $request): JsonResponse
    {
        $data = $request->validate([
            'msisdn' => ['required', 'string', 'max:20'],
            'authusername' => ['required', 'regex:/^\d+$/'],
        ]);

        $local = $this->subscribers->localMsisdn($data['msisdn']);

        if ($local === null) {
            return $this->error('INVALID_MSISDN', 'Enter a valid phone number.', 422);
        }

        $subscriber = $this->subscribers->resolve($local);

        if (!$subscriber) {
            return $this->error('NOT_REGISTERED', 'This phone number is not registered.', 404);
        }

        $account = $this->subscribers->accountFor($subscriber, $data['authusername']);

        if (!$account) {
            return $this->error('FORBIDDEN', 'This SIP number does not belong to you.', 403);
        }

        // Keep this short so the USSD balance screen answers inside the gateway budget.
        $response = $this->booth->getBalance($account->authusername, 3);
        $balance = $this->booth->extractBalance($response);

        if ($response === null || $balance === null || !is_numeric($balance)) {
            return $this->error('BOOTH_UNAVAILABLE', 'Balance is not available right now.', 502);
        }

        return response()->json([
            'status' => true,
            'data' => [
                'authusername' => $account->authusername,
                'balance' => (float) $balance,
            ],
        ]);
    }

    public function resolveSip(Request $request): JsonResponse
    {
        if ($this->thirdPartyUnavailable()) {
            return $this->error(
                'THIRD_PARTY_UNAVAILABLE',
                'Third-party lookups are temporarily unavailable.',
                503,
            );
        }

        $data = $request->validate([
            'msisdn' => ['required', 'string', 'max:20'],
            'authusername' => ['required', 'regex:/^\d+$/'],
            'withBalance' => ['sometimes', 'boolean'],
        ]);

        $local = $this->subscribers->localMsisdn($data['msisdn']);

        if ($local === null) {
            return $this->error('INVALID_MSISDN', 'Enter a valid phone number.', 422);
        }

        $caller = $this->subscribers->resolve($local);

        if (!$caller) {
            return $this->error('NOT_REGISTERED', 'This phone number is not registered.', 404);
        }

        if (!$this->subscribers->isActive($caller)) {
            return $this->error('ACCOUNT_INACTIVE', 'This Altfon account is not active.', 403);
        }

        $rateLimited = $this->sipLookupRateLimit($data['msisdn']);

        if ($rateLimited !== null) {
            return $rateLimited;
        }

        $account = $this->subscribers->accountByAuthUsername($data['authusername']);

        if (!$account) {
            return $this->error('SIP_NOT_FOUND', 'That Altfon number was not found.', 404);
        }

        $owner = $this->subscribers->subscriberForAccount($account);

        if (!$owner) {
            return $this->error('SIP_NOT_FOUND', 'That Altfon number was not found.', 404);
        }

        if (!$this->subscribers->isActive($owner) || !$this->subscribers->isAccountActive($account)) {
            return $this->error('TARGET_INACTIVE', 'That Altfon number is not active.', 403);
        }

        $payload = [
            'authusername' => $account->authusername,
            'status' => $account->status ?: 'active',
        ];

        if ($request->boolean('withBalance')) {
            // Keep this short so the USSD balance screen answers inside the gateway budget.
            $response = $this->booth->getBalance($account->authusername, 3);
            $balance = $this->booth->extractBalance($response);

            if ($response === null || $balance === null || !is_numeric($balance)) {
                return $this->error('BOOTH_UNAVAILABLE', 'Balance is not available right now.', 502);
            }

            $payload['balance'] = (float) $balance;
        }

        return response()->json([
            'status' => true,
            'data' => $payload,
        ]);
    }

    private function thirdPartyUnavailable(): bool
    {
        return !config('services.ussd.third_party_enabled', false);
    }

    private function sipLookupRateLimit(string $msisdn): ?JsonResponse
    {
        $maxAttempts = (int) config('services.ussd.third_party_rate_limit_max', 10);

        if ($maxAttempts <= 0) {
            return null;
        }

        $key = 'ussd-sip-lookup:' . ($this->subscribers->internationalMsisdn($msisdn) ?? $msisdn);
        $windowSeconds = max(
            (int) config('services.ussd.third_party_rate_limit_window_seconds', 3600),
            1,
        );

        if (RateLimiter::tooManyAttempts($key, $maxAttempts)) {
            $response = $this->error(
                'RATE_LIMITED',
                'Too many attempts. Please try again later.',
                429,
            );
            $response->headers->set('Retry-After', (string) RateLimiter::availableIn($key));

            return $response;
        }

        RateLimiter::hit($key, $windowSeconds);

        return null;
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'status' => false,
            'code' => $code,
            'message' => $message,
        ], $status);
    }
}
