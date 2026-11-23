<?php

namespace Tests\Feature;

use App\Jobs\SendOtpSmsJob;
use App\Models\SubscriberAuthModel;
use App\Models\SubscribersModel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class InternalUssdApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Queue::fake();
        Cache::flush();

        config([
            'services.ussd.internal_token' => 'test-internal-token',
            'services.ussd.internal_ip_allowlist' => [],
            'services.ussd.signup_url' => 'https://www.altfon.com',
            'services.ussd.signup_sms_ttl_seconds' => 86400,
            'services.ussd.signup_sms_delay_seconds' => 5,
            'services.ussd.third_party_enabled' => true,
            'services.ussd.third_party_rate_limit_max' => 10,
            'services.ussd.third_party_rate_limit_window_seconds' => 3600,
        ]);
    }

    private function internal()
    {
        return $this->withHeader('X-Internal-Token', 'test-internal-token');
    }

    private function createSubscriber(
        string $subscriberid = 'SUB_USSD1',
        string $phonenumber = '0249335549',
        ?string $defaultAuth = '7022875',
        string $fullname = 'Ama Mensah'
    ): SubscribersModel {
        return SubscribersModel::create([
            'subscriberid' => $subscriberid,
            'fullname' => $fullname,
            'username' => strtolower($subscriberid),
            'password' => bcrypt('secret123'),
            'phonenumber' => $phonenumber,
            'emailaddress' => strtolower($subscriberid) . '@example.com',
            'country' => 'Ghana',
            'authusername' => $defaultAuth,
            'switch_status' => 'active',
            'billing_acc_status' => 'active',
        ]);
    }

    private function createAccount(string $subscriberid, string $authusername, string $status = 'active'): SubscriberAuthModel
    {
        return SubscriberAuthModel::create([
            'subscriberid' => $subscriberid,
            'authusername' => $authusername,
            'authpassword' => 'secret',
            'status' => $status,
        ]);
    }

    public function test_internal_routes_require_a_token(): void
    {
        $this->postJson('/api/internal/ussd/lookup', ['msisdn' => '0249335549'])
            ->assertStatus(401)
            ->assertJson(['status' => false, 'code' => 'UNAUTHORIZED']);
    }

    public function test_internal_routes_preserve_the_request_id(): void
    {
        $this->createSubscriber();

        $this->internal()
            ->withHeader('X-Request-Id', 'trace-123')
            ->postJson('/api/internal/ussd/lookup', ['msisdn' => '0249335549'])
            ->assertOk()
            ->assertHeader('X-Request-Id', 'trace-123');
    }

    public function test_lookup_returns_subscriber_and_accounts(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '3891326');
        $this->createAccount('SUB_USSD1', '7022875');

        $response = $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '233249335549',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.registered', true)
            ->assertJsonPath('data.subscriber.subscriberid', 'SUB_USSD1')
            ->assertJsonPath('data.subscriber.defaultAuthusername', '7022875')
            ->assertJsonPath('data.duplicateMatches', 0)
            ->assertJsonCount(2, 'data.accounts')
            ->assertJsonPath('data.accounts.0.authusername', '7022875')
            ->assertJsonPath('data.accounts.0.isDefault', true)
            ->assertJsonPath('data.accounts.1.authusername', '3891326');
    }

    public function test_lookup_accepts_local_and_plus_prefixed_numbers(): void
    {
        $this->createSubscriber();

        $this->internal()->postJson('/api/internal/ussd/lookup', ['msisdn' => '0249335549'])
            ->assertOk()
            ->assertJsonPath('data.registered', true);

        $this->internal()->postJson('/api/internal/ussd/lookup', ['msisdn' => '+233249335549'])
            ->assertOk()
            ->assertJsonPath('data.registered', true);
    }

    public function test_lookup_reports_unknown_numbers_without_404(): void
    {
        $response = $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0240000000',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.registered', false)
            ->assertJsonCount(0, 'data.accounts');
    }

    public function test_lookup_uses_the_latest_subscriber_when_the_number_is_duplicated(): void
    {
        $this->createSubscriber('SUB_OLD', '0249335549', '7022875', 'Old User');

        $this->createSubscriber('SUB_NEW', '0249335549', '7022875', 'New User');

        DB::table('subscribers')
            ->where('subscriberid', 'SUB_NEW')
            ->update(['regdatetime' => now()->addMinute()]);

        $response = $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0249335549',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.subscriber.subscriberid', 'SUB_NEW')
            ->assertJsonPath('data.duplicateMatches', 1);
    }

    public function test_accounts_returns_balances_when_requested(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '3891326');
        $this->createAccount('SUB_USSD1', '7022875');

        Http::fake(function ($request) {
            $accesscode = $request['accesscode'] ?? null;

            return Http::response([
                'status' => 'success',
                'balance' => $accesscode === '7022875' ? '12.50' : '0.00',
            ], 200);
        });

        $response = $this->internal()->postJson('/api/internal/ussd/accounts', [
            'msisdn' => '0249335549',
            'withBalance' => true,
        ]);

        $response->assertOk()
            ->assertJsonPath('data.accounts.0.authusername', '7022875')
            ->assertJsonPath('data.accounts.0.balance', 12.5)
            ->assertJsonPath('data.accounts.1.authusername', '3891326')
            ->assertJsonPath('data.accounts.1.balance', 0);
    }

    public function test_accounts_returns_null_balance_when_booth_fails(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');

        Http::fake(function () {
            return Http::response('', 500);
        });

        $response = $this->internal()->postJson('/api/internal/ussd/accounts', [
            'msisdn' => '0249335549',
            'withBalance' => true,
        ]);

        $response->assertOk()
            ->assertJsonPath('data.accounts.0.balance', null);
    }

    public function test_balance_returns_the_booth_balance(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');

        Http::fake([
            '*/booth_getbal.php*' => Http::response(['status' => 'success', 'balance' => '42.50'], 200),
        ]);

        $response = $this->internal()->postJson('/api/internal/ussd/balance', [
            'msisdn' => '0249335549',
            'authusername' => '7022875',
        ]);

        $response->assertOk()
            ->assertJsonPath('data.authusername', '7022875')
            ->assertJsonPath('data.balance', 42.5);

        Http::assertSent(function ($request) {
            return $request->method() === 'POST'
                && str_contains($request->url(), 'booth_getbal.php')
                && $request['accesscode'] === '7022875'
                && $request['domain'] === 'ghana.altfon.net';
        });
    }

    public function test_balance_rejects_an_account_owned_by_someone_else(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');

        $this->createSubscriber('SUB_OTHER', '0557466718', '999001');
        $this->createAccount('SUB_OTHER', '999001');

        $response = $this->internal()->postJson('/api/internal/ussd/balance', [
            'msisdn' => '0249335549',
            'authusername' => '999001',
        ]);

        $response->assertStatus(403)
            ->assertJson(['status' => false, 'code' => 'FORBIDDEN']);
    }

    public function test_resolve_sip_returns_the_target_and_its_balance(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');
        $this->createSubscriber('SUB_OTHER', '0557466718', '999001');
        $this->createAccount('SUB_OTHER', '999001');

        Http::fake([
            '*/booth_getbal.php*' => Http::response(['status' => 'success', 'balance' => '42.50'], 200),
        ]);

        $response = $this->internal()->postJson('/api/internal/ussd/sip/resolve', [
            'msisdn' => '0249335549',
            'authusername' => '999001',
            'withBalance' => true,
        ]);

        $response->assertOk()
            ->assertJsonPath('data.authusername', '999001')
            ->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.balance', 42.5);

        Http::assertSent(function ($request) {
            return $request->method() === 'POST'
                && str_contains($request->url(), 'booth_getbal.php')
                && $request['accesscode'] === '999001'
                && $request['domain'] === 'ghana.altfon.net';
        });
    }

    public function test_resolve_sip_rejects_unknown_numbers(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');

        $this->internal()->postJson('/api/internal/ussd/sip/resolve', [
            'msisdn' => '0249335549',
            'authusername' => '1234567',
        ])->assertStatus(404)
            ->assertJson(['status' => false, 'code' => 'SIP_NOT_FOUND']);
    }

    public function test_resolve_sip_rejects_an_inactive_target(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');
        $target = $this->createSubscriber('SUB_OTHER', '0557466718', '999001');
        $this->createAccount('SUB_OTHER', '999001');
        $target->update(['billing_acc_status' => 'suspended']);

        $this->internal()->postJson('/api/internal/ussd/sip/resolve', [
            'msisdn' => '0249335549',
            'authusername' => '999001',
        ])->assertStatus(403)
            ->assertJson(['status' => false, 'code' => 'TARGET_INACTIVE']);
    }

    public function test_resolve_sip_requires_a_registered_caller(): void
    {
        $this->internal()->postJson('/api/internal/ussd/sip/resolve', [
            'msisdn' => '0240000000',
            'authusername' => '999001',
        ])->assertStatus(404)
            ->assertJson(['status' => false, 'code' => 'NOT_REGISTERED']);
    }

    public function test_resolve_sip_is_rate_limited_per_caller(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');
        $this->createSubscriber('SUB_OTHER', '0557466718', '999001');
        $this->createAccount('SUB_OTHER', '999001');
        config(['services.ussd.third_party_rate_limit_max' => 2]);

        $payload = ['msisdn' => '0249335549', 'authusername' => '999001'];

        $this->internal()->postJson('/api/internal/ussd/sip/resolve', $payload)->assertOk();
        $this->internal()->postJson('/api/internal/ussd/sip/resolve', $payload)->assertOk();

        $this->internal()->postJson('/api/internal/ussd/sip/resolve', $payload)
            ->assertStatus(429)
            ->assertJson(['status' => false, 'code' => 'RATE_LIMITED'])
            ->assertHeader('Retry-After');
    }

    public function test_resolve_sip_is_blocked_when_third_party_is_disabled(): void
    {
        config(['services.ussd.third_party_enabled' => false]);

        $this->internal()->postJson('/api/internal/ussd/sip/resolve', [
            'msisdn' => '0249335549',
            'authusername' => '999001',
        ])->assertStatus(503)
            ->assertJson(['status' => false, 'code' => 'THIRD_PARTY_UNAVAILABLE']);
    }

    public function test_balance_returns_502_when_booth_fails(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');

        Http::fake([
            '*/booth_getbal.php*' => Http::response('', 500),
        ]);

        $response = $this->internal()->postJson('/api/internal/ussd/balance', [
            'msisdn' => '0249335549',
            'authusername' => '7022875',
        ]);

        $response->assertStatus(502)
            ->assertJson(['status' => false, 'code' => 'BOOTH_UNAVAILABLE']);
    }

    public function test_accounts_returns_404_for_unknown_numbers(): void
    {
        $response = $this->internal()->postJson('/api/internal/ussd/accounts', [
            'msisdn' => '0240000000',
        ]);

        $response->assertStatus(404)
            ->assertJson(['status' => false, 'code' => 'NOT_REGISTERED']);
    }

    public function test_existing_api_routes_still_work(): void
    {
        $this->getJson('/api/v1/does-not-exist')
            ->assertStatus(404)
            ->assertJson([
                'status' => false,
                'error' => ['code' => 404],
            ]);

        $this->getJson('/api/user')->assertStatus(401);
    }

    public function test_unregistered_lookup_queues_a_signup_sms_once(): void
    {
        $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0240000000',
        ])->assertOk();

        Queue::assertPushed(SendOtpSmsJob::class, function (SendOtpSmsJob $job) {
            return $job->phone === '0240000000'
                && str_contains($job->message, 'https://www.altfon.com')
                && str_contains($job->message, 'does not have an Altfon account');
        });

        // Same number within the 24-hour window: no second SMS.
        $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0240000000',
        ])->assertOk();

        Queue::assertPushedTimes(SendOtpSmsJob::class, 1);
    }

    public function test_inactive_account_lookup_queues_a_help_sms(): void
    {
        $subscriber = $this->createSubscriber();
        $subscriber->update(['billing_acc_status' => 'suspended']);

        $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0249335549',
        ])->assertOk()->assertJsonPath('data.registered', true);

        Queue::assertPushed(SendOtpSmsJob::class, function (SendOtpSmsJob $job) {
            return str_contains($job->message, 'not active')
                && str_contains($job->message, 'https://www.altfon.com');
        });
    }

    public function test_account_without_a_number_queues_a_help_sms(): void
    {
        $this->createSubscriber();

        $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0249335549',
        ])->assertOk()->assertJsonPath('data.registered', true);

        Queue::assertPushed(SendOtpSmsJob::class, function (SendOtpSmsJob $job) {
            return str_contains($job->message, 'No Altfon number')
                && str_contains($job->message, 'https://www.altfon.com');
        });
    }

    public function test_registered_account_lookup_does_not_queue_a_signup_sms(): void
    {
        $this->createSubscriber();
        $this->createAccount('SUB_USSD1', '7022875');

        $this->internal()->postJson('/api/internal/ussd/lookup', [
            'msisdn' => '0249335549',
        ])->assertOk()->assertJsonPath('data.registered', true);

        Queue::assertNotPushed(SendOtpSmsJob::class);
    }
}
