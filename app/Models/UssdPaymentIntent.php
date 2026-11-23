<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class UssdPaymentIntent extends Model
{
    public const STATUS_PENDING = 'pending';
    public const STATUS_PROCESSING = 'processing';
    public const STATUS_COMPLETED = 'completed';
    public const STATUS_FAILED = 'failed';
    public const STATUS_PENDING_TOPUP = 'pending_topup';

    protected $table = 'ussd_payment_intents';

    protected $fillable = [
        'reference',
        'subscriberid',
        'payer_subscriberid',
        'is_third_party',
        'authusername',
        'msisdn',
        'amount',
        'network',
        'provider',
        'external_ref',
        'status',
        'requires_otp',
        'failure_reason',
        'topup_attempts',
        'paid_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'is_third_party' => 'boolean',
            'requires_otp' => 'boolean',
            'topup_attempts' => 'integer',
            'paid_at' => 'datetime',
        ];
    }
}
