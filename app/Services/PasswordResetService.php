<?php

namespace App\Services;

use App\Models\AdminModel;
use App\Models\SubscribersModel;
use App\Support\Msisdn;
use Carbon\Carbon;
use Illuminate\Support\Facades\Hash;

class PasswordResetService
{
    public const TTL_MINUTES = 15;
    public const MAX_ATTEMPTS = 5;

    public function issue(SubscribersModel|AdminModel $account): string
    {
        $token = sprintf('%06d', random_int(0, 999999));

        $account->forceFill([
            'password_reset_token' => $this->hashToken($token),
            'password_reset_expiration' => now()->addMinutes(self::TTL_MINUTES),
            'password_reset_attempts' => 0,
        ])->save();

        return $token;
    }

    public function hashToken(string $token): string
    {
        return hash_hmac('sha256', $token, (string) config('app.key'));
    }

    public function subscriberByPhone(string $phone): ?SubscribersModel
    {
        $candidates = Msisdn::storageCandidates($phone);
        if ($candidates === []) {
            return null;
        }

        return SubscribersModel::whereIn('phonenumber', $candidates)->first();
    }

    public function subscriberByEmail(string $email): ?SubscribersModel
    {
        $email = trim($email);
        if ($email === '') {
            return null;
        }

        return SubscribersModel::whereRaw('LOWER(emailaddress) = ?', [strtolower($email)])->first();
    }

    public function subscriberByIdentifier(string $identifier): ?SubscribersModel
    {
        $identifier = trim($identifier);
        if ($identifier === '') {
            return null;
        }

        if (str_contains($identifier, '@')) {
            return $this->subscriberByEmail($identifier);
        }

        return $this->subscriberByPhone($identifier);
    }

    public function findSubscriberByToken(string $token): ?SubscribersModel
    {
        return SubscribersModel::where('password_reset_token', $this->hashToken($token))->first();
    }

    public function adminByIdentifier(string $identifier): ?AdminModel
    {
        $identifier = trim($identifier);
        if ($identifier === '') {
            return null;
        }

        return AdminModel::where('username', $identifier)
            ->orWhereRaw('LOWER(email) = ?', [strtolower($identifier)])
            ->first();
    }

    public function validate(SubscribersModel|AdminModel $account, string $token): bool
    {
        if (!$account->password_reset_token || !$account->password_reset_expiration) {
            return false;
        }

        if (Carbon::parse($account->password_reset_expiration)->isPast()) {
            $this->clear($account);
            return false;
        }

        if (!hash_equals((string) $account->password_reset_token, $this->hashToken($token))) {
            $this->recordFailedAttempt($account);
            return false;
        }

        return true;
    }

    public function recordFailedAttempt(SubscribersModel|AdminModel $account): void
    {
        $attempts = (int) $account->password_reset_attempts + 1;

        if ($attempts >= self::MAX_ATTEMPTS) {
            $this->clear($account);
            return;
        }

        $account->forceFill(['password_reset_attempts' => $attempts])->save();
    }

    public function complete(SubscribersModel|AdminModel $account, string $password): void
    {
        $account->forceFill([
            'password' => Hash::make($password),
            'password_reset_token' => null,
            'password_reset_expiration' => null,
            'password_reset_attempts' => 0,
        ])->save();
    }

    public function clear(SubscribersModel|AdminModel $account): void
    {
        $account->forceFill([
            'password_reset_token' => null,
            'password_reset_expiration' => null,
            'password_reset_attempts' => 0,
        ])->save();
    }

    public function sendSubscriberCode(SubscribersModel $subscriber, string $token): void
    {
        if ($subscriber->phonenumber) {
            queue_otp_sms(
                $subscriber->phonenumber,
                "Your Altfon password reset code is: {$token}. It expires in " . self::TTL_MINUTES . " minutes."
            );
        }

        if ($subscriber->emailaddress) {
            send_email_otp($subscriber->emailaddress, $token, 'password_reset', self::TTL_MINUTES);
        }
    }

    public function sendAdminCode(AdminModel $admin, string $token): void
    {
        if ($admin->email) {
            send_email_otp($admin->email, $token, 'password_reset', self::TTL_MINUTES);
        }
    }
}
