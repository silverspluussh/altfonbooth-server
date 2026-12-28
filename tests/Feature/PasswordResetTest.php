<?php

namespace Tests\Feature;

use App\Jobs\SendOtpSmsJob;
use App\Mail\OtpMail;
use App\Models\AdminModel;
use App\Models\SubscribersModel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(\Illuminate\Routing\Middleware\ThrottleRequests::class);
        Http::fake();
    }

    private function makeSubscriber(): SubscribersModel
    {
        return SubscribersModel::create([
            'subscriberid' => 'SUB_RESET001',
            'fullname' => 'Reset User',
            'username' => 'resetuser',
            'password' => Hash::make('OldPassword123'),
            'phonenumber' => '0241234567',
            'emailaddress' => 'reset@example.com',
            'country' => 'Ghana',
        ]);
    }

    private function makeAdmin(): AdminModel
    {
        return AdminModel::create([
            'name' => 'Reset Admin',
            'username' => 'resetadmin',
            'email' => 'reset.admin@example.com',
            'password' => Hash::make('OldPassword123'),
            'role' => 'manager',
        ]);
    }

    private function otpFromMail(): string
    {
        $otp = null;

        Mail::assertQueued(OtpMail::class, function (OtpMail $mail) use (&$otp) {
            $otp = $mail->otp;
            return true;
        });

        return (string) $otp;
    }

    private function otpFromSmsJob(): string
    {
        $otp = null;

        Queue::assertPushed(SendOtpSmsJob::class, function (SendOtpSmsJob $job) use (&$otp) {
            if (preg_match('/\b(\d{6})\b/', $job->message, $matches)) {
                $otp = $matches[1];
            }
            return true;
        });

        return (string) $otp;
    }

    public function test_subscriber_can_request_reset_by_phone_and_otp_goes_to_phone_and_email(): void
    {
        Mail::fake();
        Queue::fake();
        $subscriber = $this->makeSubscriber();

        $this->postJson('/api/password/request', [
            'phonenumber' => '233241234567',
        ])->assertOk()->assertJson(['status' => true]);

        $otp = $this->otpFromMail();
        $this->assertMatchesRegularExpression('/^\d{6}$/', $otp);
        $this->assertSame($otp, $this->otpFromSmsJob());

        $subscriber->refresh();
        $this->assertNotNull($subscriber->password_reset_token);
        $this->assertNotSame($otp, $subscriber->password_reset_token);
        $this->assertTrue(Carbon::parse($subscriber->password_reset_expiration)->isFuture());

        Mail::assertQueued(OtpMail::class, function (OtpMail $mail) use ($otp) {
            return $mail->hasTo('reset@example.com')
                && $mail->otp === $otp
                && $mail->purpose === 'password_reset'
                && $mail->expiresInMinutes === 15;
        });
    }

    public function test_subscriber_can_request_reset_by_email(): void
    {
        Mail::fake();
        Queue::fake();
        $subscriber = $this->makeSubscriber();

        $this->postJson('/api/password/request', [
            'email' => 'reset@example.com',
        ])->assertOk()->assertJson(['status' => true]);

        $otp = $this->otpFromMail();
        $this->assertNotNull($subscriber->fresh()->password_reset_token);

        $this->postJson('/api/password/reset', [
            'identifier' => 'reset@example.com',
            'token' => $otp,
            'password' => 'NewPassword123',
            'confirm_password' => 'NewPassword123',
        ])->assertOk()->assertJson(['status' => true]);

        $subscriber->refresh();
        $this->assertTrue(Hash::check('NewPassword123', $subscriber->password));
        $this->assertFalse(Hash::check('OldPassword123', $subscriber->password));
        $this->assertNull($subscriber->password_reset_token);
        $this->assertNull($subscriber->password_reset_expiration);
    }

    public function test_subscriber_reset_supports_legacy_token_only_payload(): void
    {
        Mail::fake();
        Queue::fake();
        $this->makeSubscriber();

        $this->postJson('/api/password/request', ['phonenumber' => '0241234567'])->assertOk();
        $otp = $this->otpFromMail();

        $this->postJson('/api/password/reset', [
            'token' => $otp,
            'password' => 'LegacyPassword123',
            'confirm_password' => 'LegacyPassword123',
        ])->assertOk()->assertJson(['status' => true]);

        $this->assertTrue(Hash::check('LegacyPassword123', SubscribersModel::where('username', 'resetuser')->first()->password));
    }

    public function test_subscriber_reset_rejects_wrong_token_and_invalidates_after_max_attempts(): void
    {
        Mail::fake();
        Queue::fake();
        $subscriber = $this->makeSubscriber();

        $this->postJson('/api/password/request', ['phonenumber' => '0241234567'])->assertOk();
        $otp = $this->otpFromMail();
        $wrongOtp = $otp === '000000' ? '111111' : '000000';

        for ($attempt = 1; $attempt <= 5; $attempt++) {
            $this->postJson('/api/password/reset', [
                'identifier' => '0241234567',
                'token' => $wrongOtp,
                'password' => 'NewPassword123',
                'confirm_password' => 'NewPassword123',
            ])->assertStatus(400)->assertJson(['status' => false]);
        }

        $this->assertNull($subscriber->fresh()->password_reset_token);
    }

    public function test_subscriber_reset_rejects_expired_code(): void
    {
        Mail::fake();
        Queue::fake();
        $subscriber = $this->makeSubscriber();

        $this->postJson('/api/password/request', ['phonenumber' => '0241234567'])->assertOk();
        $otp = $this->otpFromMail();

        $subscriber->forceFill(['password_reset_expiration' => now()->subMinute()])->save();

        $this->postJson('/api/password/reset', [
            'identifier' => '0241234567',
            'token' => $otp,
            'password' => 'NewPassword123',
            'confirm_password' => 'NewPassword123',
        ])->assertStatus(400)->assertJson(['status' => false]);

        $this->assertNull($subscriber->fresh()->password_reset_token);
    }

    public function test_unknown_subscriber_request_returns_generic_success_without_sending(): void
    {
        Mail::fake();
        Queue::fake();

        $this->postJson('/api/password/request', [
            'email' => 'missing@example.com',
        ])->assertOk()->assertJson(['status' => true]);

        Mail::assertNothingQueued();
        Queue::assertNothingPushed();
    }

    public function test_admin_can_request_and_complete_password_reset_by_email(): void
    {
        Mail::fake();
        $admin = $this->makeAdmin();

        $this->postJson('/api/admin/password/request', [
            'identifier' => 'resetadmin',
        ])->assertOk()->assertJson(['status' => true]);

        $otp = $this->otpFromMail();

        Mail::assertQueued(OtpMail::class, function (OtpMail $mail) use ($otp) {
            return $mail->hasTo('reset.admin@example.com')
                && $mail->otp === $otp
                && $mail->purpose === 'password_reset';
        });

        $admin->refresh();
        $this->assertNotNull($admin->password_reset_token);
        $this->assertNotSame($otp, $admin->password_reset_token);

        $this->postJson('/api/admin/password/reset', [
            'identifier' => 'reset.admin@example.com',
            'token' => $otp,
            'password' => 'NewAdminPassword123',
            'confirm_password' => 'NewAdminPassword123',
        ])->assertOk()->assertJson(['status' => true]);

        $admin->refresh();
        $this->assertTrue(Hash::check('NewAdminPassword123', $admin->password));
        $this->assertFalse(Hash::check('OldPassword123', $admin->password));
        $this->assertNull($admin->password_reset_token);
    }

    public function test_unknown_admin_request_returns_generic_success_without_sending(): void
    {
        Mail::fake();

        $this->postJson('/api/admin/password/request', [
            'identifier' => 'missing-admin',
        ])->assertOk()->assertJson(['status' => true]);

        Mail::assertNothingQueued();
    }

    public function test_admin_reset_rejects_wrong_token_and_invalidates_after_max_attempts(): void
    {
        Mail::fake();
        $admin = $this->makeAdmin();

        $this->postJson('/api/admin/password/request', ['identifier' => 'resetadmin'])->assertOk();
        $otp = $this->otpFromMail();
        $wrongOtp = $otp === '000000' ? '111111' : '000000';

        for ($attempt = 1; $attempt <= 5; $attempt++) {
            $this->postJson('/api/admin/password/reset', [
                'identifier' => 'resetadmin',
                'token' => $wrongOtp,
                'password' => 'NewAdminPassword123',
                'confirm_password' => 'NewAdminPassword123',
            ])->assertStatus(400)->assertJson(['status' => false]);
        }

        $this->assertNull($admin->fresh()->password_reset_token);
    }
}
