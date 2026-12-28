<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subscribers', function (Blueprint $table) {
            $table->string('password_reset_token', 255)->nullable()->change();
            $table->unsignedTinyInteger('password_reset_attempts')->default(0)->after('password_reset_expiration');
            $table->index('password_reset_token', 'idx_subscribers_password_reset_token');
        });

        Schema::table('admins', function (Blueprint $table) {
            $table->string('password_reset_token', 255)->nullable()->after('role');
            $table->dateTime('password_reset_expiration')->nullable()->after('password_reset_token');
            $table->unsignedTinyInteger('password_reset_attempts')->default(0)->after('password_reset_expiration');
            $table->index('password_reset_token', 'idx_admins_password_reset_token');
        });
    }

    public function down(): void
    {
        Schema::table('admins', function (Blueprint $table) {
            $table->dropIndex('idx_admins_password_reset_token');
            $table->dropColumn([
                'password_reset_token',
                'password_reset_expiration',
                'password_reset_attempts',
            ]);
        });

        Schema::table('subscribers', function (Blueprint $table) {
            $table->dropIndex('idx_subscribers_password_reset_token');
            $table->dropColumn('password_reset_attempts');
            $table->string('password_reset_token', 50)->nullable()->change();
        });
    }
};
