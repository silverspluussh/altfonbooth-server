<?php

namespace Database\Seeders;

use App\Models\AdminModel;
use App\Models\Country;
use App\Models\PrepaidCredit;
use App\Models\SubscriberAuthModel;
use App\Models\SubscriberChannelModel;
use App\Models\SubscriberDestModel;
use App\Models\SubscribersModel;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class LocalPortalDemoSeeder extends Seeder
{
    public function run(): void
    {
        AdminModel::updateOrCreate(
            ['username' => 'demo_admin'],
            [
                'name' => 'Demo Admin',
                'email' => 'demo.admin@altfon.local',
                'password' => Hash::make('DemoAdmin!2026'),
                'role' => 'super_admin',
            ]
        );

        AdminModel::updateOrCreate(
            ['username' => 'demo_manager'],
            [
                'name' => 'Demo Manager',
                'email' => 'demo.manager@altfon.local',
                'password' => Hash::make('DemoManager!2026'),
                'role' => 'manager',
            ]
        );

        $country = Country::updateOrCreate(
            ['name' => 'Ghana'],
            [
                'iso_code' => 'GH',
                'dial_code' => '233',
                'domain' => 'ghana.altfon.net',
                'is_active' => true,
                'sort_order' => 1,
            ]
        );

        $existing = SubscribersModel::where('username', 'demo_user')
            ->orWhere('emailaddress', 'demo.user@altfon.local')
            ->orWhere('subscriberid', 'SUB_DEMO001')
            ->get();

        foreach ($existing as $subscriber) {
            $authIds = SubscriberAuthModel::where('subscriberid', $subscriber->subscriberid)->pluck('id');
            $authUsernames = SubscriberAuthModel::where('subscriberid', $subscriber->subscriberid)->pluck('authusername');

            PrepaidCredit::whereIn('authusername', $authUsernames)->delete();
            SubscriberDestModel::where('subscriberid', $subscriber->subscriberid)->delete();
            SubscriberAuthModel::whereIn('id', $authIds)->delete();
            SubscriberChannelModel::where('subscriberid', $subscriber->subscriberid)->delete();
            $subscriber->delete();
        }

        $subscriber = SubscribersModel::create([
            'subscriberid' => 'SUB_DEMO001',
            'fullname' => 'Demo Subscriber',
            'username' => 'demo_user',
            'password' => Hash::make('DemoUser!2026'),
            'phonenumber' => '233240000101',
            'emailaddress' => 'demo.user@altfon.local',
            'country' => 'Ghana',
            'country_id' => $country->id,
            'has_mobile_account' => true,
            'has_booth_account' => true,
            'domain' => 'ghana.altfon.net',
            'authusername' => '700200',
            'switch_status' => 'active',
            'billing_acc_status' => 'active',
        ]);

        $boothDefault = SubscriberAuthModel::create([
            'subscriberid' => $subscriber->subscriberid,
            'channel' => SubscriberChannelModel::BOOTH,
            'authusername' => '700100',
            'authpassword' => 'DemoSipPass!2026',
            'status' => 'active',
        ]);

        $boothSecond = SubscriberAuthModel::create([
            'subscriberid' => $subscriber->subscriberid,
            'channel' => SubscriberChannelModel::BOOTH,
            'authusername' => '700101',
            'authpassword' => 'DemoSipPass!2026',
            'status' => 'active',
        ]);

        $boothThird = SubscriberAuthModel::create([
            'subscriberid' => $subscriber->subscriberid,
            'channel' => SubscriberChannelModel::BOOTH,
            'authusername' => '700102',
            'authpassword' => 'DemoSipPass!2026',
            'status' => 'inactive',
        ]);

        $mobileDefault = SubscriberAuthModel::create([
            'subscriberid' => $subscriber->subscriberid,
            'channel' => SubscriberChannelModel::MOBILE,
            'authusername' => '700200',
            'authpassword' => 'DemoSipPass!2026',
            'status' => 'active',
        ]);

        SubscriberChannelModel::create([
            'subscriberid' => $subscriber->subscriberid,
            'channel' => SubscriberChannelModel::BOOTH,
            'country_id' => null,
            'domain' => 'booth.altfon.net',
            'default_auth_id' => $boothDefault->id,
            'status' => 'active',
        ]);

        SubscriberChannelModel::create([
            'subscriberid' => $subscriber->subscriberid,
            'channel' => SubscriberChannelModel::MOBILE,
            'country_id' => $country->id,
            'domain' => 'ghana.altfon.net',
            'default_auth_id' => $mobileDefault->id,
            'status' => 'active',
        ]);

        $destinations = [
            ['authusername' => '700100', 'destination' => '233240000901', 'status' => 'active'],
            ['authusername' => '700100', 'destination' => '233240000902', 'status' => 'active'],
            ['authusername' => '700101', 'destination' => '233240000903', 'status' => 'active'],
            ['authusername' => '700200', 'destination' => '233240000904', 'status' => 'active'],
        ];

        foreach ($destinations as $destination) {
            SubscriberDestModel::create([
                'subscriberid' => $subscriber->subscriberid,
            ] + $destination);
        }

        $credits = [
            ['authusername' => '700100', 'amount' => 120.00, 'transaction_id' => 'DEMO_TXN_001', 'status' => PrepaidCredit::STATUS_COMPLETED, 'source' => 'admin', 'days_ago' => 5],
            ['authusername' => '700100', 'amount' => 50.00, 'transaction_id' => 'DEMO_TXN_002', 'status' => PrepaidCredit::STATUS_COMPLETED, 'source' => 'paystack', 'days_ago' => 3],
            ['authusername' => '700101', 'amount' => 25.00, 'transaction_id' => 'DEMO_TXN_003', 'status' => PrepaidCredit::STATUS_COMPLETED, 'source' => 'paystack', 'days_ago' => 2],
            ['authusername' => '700200', 'amount' => 75.00, 'transaction_id' => 'DEMO_TXN_004', 'status' => PrepaidCredit::STATUS_COMPLETED, 'source' => 'paystack', 'days_ago' => 1],
            ['authusername' => '700100', 'amount' => 20.00, 'transaction_id' => 'DEMO_TXN_005', 'status' => PrepaidCredit::STATUS_PROCESSING, 'source' => 'paystack', 'days_ago' => 0],
        ];

        foreach ($credits as $credit) {
            $created = PrepaidCredit::create([
                'authusername' => $credit['authusername'],
                'amount' => $credit['amount'],
                'transaction_id' => $credit['transaction_id'],
                'status' => $credit['status'],
                'source' => $credit['source'],
                'topup_attempts' => 1,
                'paid_at' => now()->subDays($credit['days_ago']),
                'last_attempt_at' => now()->subDays($credit['days_ago']),
            ]);

            DB::table('prepaid_credits')->where('id', $created->id)->update([
                'created_at' => now()->subDays($credit['days_ago']),
                'updated_at' => now()->subDays($credit['days_ago']),
            ]);
        }

        $this->command?->info('Local portal accounts seeded:');
        $this->command?->info('Super admin: demo_admin / DemoAdmin!2026');
        $this->command?->info('Manager: demo_manager / DemoManager!2026');
        $this->command?->info('Subscriber: demo_user / DemoUser!2026');
    }
}
