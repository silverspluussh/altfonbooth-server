<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ussd_payment_intents', function (Blueprint $table) {
            $table->string('payer_subscriberid', 20)->nullable()->after('subscriberid');
            $table->boolean('is_third_party')->default(false)->after('payer_subscriberid');

            $table->index(['payer_subscriberid', 'created_at'], 'idx_intent_payer_created');
        });
    }

    public function down(): void
    {
        Schema::table('ussd_payment_intents', function (Blueprint $table) {
            $table->dropIndex('idx_intent_payer_created');
            $table->dropColumn(['payer_subscriberid', 'is_third_party']);
        });
    }
};
