<!DOCTYPE html>
<html>
<head>
    <title>{{ ($purpose ?? 'verification') === 'password_reset' ? 'Reset your Altfon password' : 'Your OTP Code' }}</title>
</head>
<body style="font-family: sans-serif; line-height: 1.6; color: #333;">
    <h2>Hello!</h2>
    @if (($purpose ?? 'verification') === 'password_reset')
        <p>We received a request to reset your Altfon password. Use this code:</p>
    @else
        <p>Your verification code is:</p>
    @endif
    <h1 style="color: #4A90E2; letter-spacing: 2px;">{{ $otp }}</h1>
    <p>This code will expire in {{ $expiresInMinutes ?? 10 }} minutes.</p>
    @if (($purpose ?? 'verification') === 'password_reset')
        <p>If you did not request a password reset, you can safely ignore this email.</p>
    @else
        <p>If you did not request this code, please ignore this email.</p>
    @endif
    <br>
    <p>Best regards,<br>The AltFonBooth Team</p>
</body>
</html>
