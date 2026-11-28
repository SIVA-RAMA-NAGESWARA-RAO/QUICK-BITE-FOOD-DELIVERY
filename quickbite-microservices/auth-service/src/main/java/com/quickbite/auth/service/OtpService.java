package com.quickbite.auth.service;

import com.quickbite.auth.domain.OtpToken;
import com.quickbite.auth.domain.OtpToken.Purpose;
import com.quickbite.auth.domain.User;
import com.quickbite.auth.dto.AuthDtos.AuthResponse;
import com.quickbite.auth.dto.AuthDtos.OtpResponse;
import com.quickbite.auth.repository.OtpTokenRepository;
import com.quickbite.auth.repository.UserRepository;
import com.quickbite.common.exception.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;

/**
 * One-time passwords for passwordless login and password reset.
 * Codes are 6 digits, BCrypt-hashed at rest, expire in a few minutes, are single use,
 * rate limited per e-mail and locked after too many wrong guesses.
 */
@Service
@Transactional(noRollbackFor = ApiException.class)
public class OtpService {

    private static final Logger log = LoggerFactory.getLogger(OtpService.class);
    private static final SecureRandom RANDOM = new SecureRandom();

    private final OtpTokenRepository otps;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final AuthService authService;
    private final Duration ttl;
    private final int maxAttempts;
    private final Duration resend;
    private final boolean exposeInResponse;

    public OtpService(OtpTokenRepository otps, UserRepository users, PasswordEncoder encoder, AuthService authService,
                      @Value("${quickbite.otp.ttl-minutes:5}") long ttlMinutes,
                      @Value("${quickbite.otp.max-attempts:5}") int maxAttempts,
                      @Value("${quickbite.otp.resend-seconds:20}") long resendSeconds,
                      @Value("${quickbite.otp.expose-in-response:false}") boolean exposeInResponse) {
        this.otps = otps;
        this.users = users;
        this.encoder = encoder;
        this.authService = authService;
        this.ttl = Duration.ofMinutes(ttlMinutes);
        this.maxAttempts = maxAttempts;
        this.resend = Duration.ofSeconds(resendSeconds);
        this.exposeInResponse = exposeInResponse;
    }

    public OtpResponse request(String email, Purpose purpose) {
        Purpose p = purpose == null ? Purpose.LOGIN : purpose;
        String generic = "If an account exists for this e-mail, a 6 digit OTP has been sent. It is valid for "
                + ttl.toMinutes() + " minutes.";
        User user = users.findByEmailIgnoreCase(email).orElse(null);
        if (user == null) {
            return new OtpResponse(generic, ttl.toSeconds(), null);
        }
        if (!user.isEnabled()) {
            throw ApiException.forbidden("This account has been disabled. Contact support.");
        }
        otps.findFirstByEmailIgnoreCaseAndPurposeOrderByCreatedAtDesc(email, p).ifPresent(prev -> {
            if (!prev.isConsumed() && prev.getCreatedAt().plus(resend).isAfter(Instant.now())) {
                long wait = Duration.between(Instant.now(), prev.getCreatedAt().plus(resend)).toSeconds() + 1;
                throw ApiException.tooManyRequests("Please wait " + wait + "s before requesting another OTP");
            }
        });

        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        OtpToken t = new OtpToken();
        t.setEmail(user.getEmail());
        t.setPurpose(p);
        t.setCodeHash(encoder.encode(code));
        t.setExpiresAt(Instant.now().plus(ttl));
        otps.save(t);
        // Stand-in for an SMS / e-mail gateway. Visible in the auth-service console during demos.
        log.warn("=== QuickBite OTP for {} ({}): {} (valid {} min) ===", user.getEmail(), p, code, ttl.toMinutes());
        return new OtpResponse(generic, ttl.toSeconds(), exposeInResponse ? code : null);
    }

    public AuthResponse verifyLogin(String email, String code) {
        User user = consume(email, code, Purpose.LOGIN);
        return authService.loginVerified(user);
    }

    public void resetPassword(String email, String code, String newPassword) {
        User user = consume(email, code, Purpose.RESET);
        authService.changePassword(user, newPassword);
    }

    private User consume(String email, String code, Purpose purpose) {
        OtpToken t = otps.findFirstByEmailIgnoreCaseAndPurposeOrderByCreatedAtDesc(email, purpose)
                .filter(o -> !o.isConsumed())
                .orElseThrow(() -> ApiException.unauthorized("No active OTP for this e-mail. Request a new one."));
        if (t.getExpiresAt().isBefore(Instant.now())) {
            t.setConsumed(true);
            throw ApiException.unauthorized("OTP has expired. Request a new one.");
        }
        t.setAttempts(t.getAttempts() + 1);
        if (t.getAttempts() > maxAttempts) {
            t.setConsumed(true);
            throw ApiException.tooManyRequests("Too many wrong attempts. Request a new OTP.");
        }
        if (!encoder.matches(code, t.getCodeHash())) {
            int left = maxAttempts - t.getAttempts();
            throw ApiException.unauthorized("Incorrect OTP. " + left + " attempt(s) left.");
        }
        t.setConsumed(true);
        return users.findByEmailIgnoreCase(email).orElseThrow(() -> ApiException.unauthorized("Account not found"));
    }

    @Scheduled(fixedDelay = 600_000)
    public void purgeExpired() {
        int n = otps.deleteExpired(Instant.now().minus(Duration.ofHours(1)));
        if (n > 0) log.debug("Purged {} expired OTPs", n);
    }
}
