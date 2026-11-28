package com.quickbite.auth.service;

import com.quickbite.auth.domain.RefreshToken;
import com.quickbite.auth.domain.User;
import com.quickbite.auth.dto.AuthDtos.*;
import com.quickbite.auth.repository.RefreshTokenRepository;
import com.quickbite.auth.repository.UserRepository;
import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.model.Role;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.common.security.JwtTokenProvider;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Core identity use cases. The class level transaction does NOT roll back on ApiException so that
 * failed-login counters / OTP attempt counters are persisted even when the request is rejected.
 */
@Service
@Transactional(noRollbackFor = ApiException.class)
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder encoder;
    private final JwtTokenProvider jwt;
    private final int maxFailed;
    private final Duration lockDuration;
    private final Duration refreshTtl;

    public AuthService(UserRepository users, RefreshTokenRepository refreshTokens, PasswordEncoder encoder,
                       JwtTokenProvider jwt,
                       @Value("${quickbite.login.max-failed-attempts:5}") int maxFailed,
                       @Value("${quickbite.login.lock-minutes:5}") long lockMinutes,
                       @Value("${quickbite.jwt.refresh-ttl-days:7}") long refreshDays) {
        this.users = users;
        this.refreshTokens = refreshTokens;
        this.encoder = encoder;
        this.jwt = jwt;
        this.maxFailed = maxFailed;
        this.lockDuration = Duration.ofMinutes(lockMinutes);
        this.refreshTtl = Duration.ofDays(refreshDays);
    }

    public AuthResponse register(RegisterRequest req) {
        if (req.role() == Role.ADMIN) {
            throw ApiException.forbidden("ADMIN accounts cannot be self-registered");
        }
        if (users.existsByEmailIgnoreCase(req.email())) {
            throw ApiException.conflict("An account with this e-mail already exists");
        }
        User u = new User();
        u.setName(req.name().trim());
        u.setEmail(req.email().trim().toLowerCase());
        u.setPhone(req.phone() == null || req.phone().isBlank() ? null : req.phone().trim());
        u.setPasswordHash(encoder.encode(req.password()));
        u.setRole(req.role());
        users.save(u);
        log.info("Registered user {} as {}", u.getEmail(), u.getRole());
        return issueTokens(u);
    }

    public AuthResponse login(LoginRequest req) {
        User u = users.findByEmailIgnoreCase(req.email()).orElse(null);
        if (u == null) {
            // same message + similar cost as a wrong password: do not leak which e-mails exist
            encoder.matches(req.password(), "$2a$10$7EqJtq98hPqEX7fNZaFWoOa7dQ4q8nBq5uQJxk0pYV1tT1Qb0VQ9e");
            throw ApiException.unauthorized("Invalid e-mail or password");
        }
        assertCanAuthenticate(u);
        if (!encoder.matches(req.password(), u.getPasswordHash())) {
            registerFailure(u);
            throw ApiException.unauthorized("Invalid e-mail or password");
        }
        return success(u);
    }

    /** Called by OtpService after the code was verified. */
    public AuthResponse loginVerified(User u) {
        assertCanAuthenticate(u);
        return success(u);
    }

    public AuthResponse refresh(String token) {
        RefreshToken rt = refreshTokens.findByToken(token)
                .orElseThrow(() -> ApiException.unauthorized("Refresh token is invalid"));
        if (rt.isRevoked() || rt.getExpiresAt().isBefore(Instant.now())) {
            throw ApiException.unauthorized("Refresh token expired or revoked, please sign in again");
        }
        User u = users.findById(rt.getUserId()).orElseThrow(() -> ApiException.unauthorized("Account no longer exists"));
        if (!u.isEnabled()) {
            throw ApiException.forbidden("This account has been disabled");
        }
        rt.setRevoked(true); // rotation: every refresh token is single use
        return issueTokens(u);
    }

    public void logout(String refreshToken) {
        refreshTokens.findByToken(refreshToken).ifPresent(t -> t.setRevoked(true));
    }

    @Transactional(readOnly = true)
    public UserDto me(Long userId) {
        return UserDto.from(users.findById(userId).orElseThrow(() -> ApiException.notFound("User not found")));
    }

    @Transactional(readOnly = true)
    public PageResponse<UserDto> listUsers(String q, int page, int size) {
        var pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100), Sort.by("id"));
        var result = (q == null || q.isBlank()) ? users.findAll(pageable) : users.search(q.trim(), pageable);
        return PageResponse.of(result, UserDto::from);
    }

    public UserDto setEnabled(Long id, boolean enabled, AuthenticatedUser actor) {
        User u = users.findById(id).orElseThrow(() -> ApiException.notFound("User not found"));
        if (u.getId().equals(actor.userId())) {
            throw ApiException.badRequest("You cannot disable your own account");
        }
        u.setEnabled(enabled);
        if (!enabled) {
            refreshTokens.revokeAllForUser(u.getId());
        }
        return UserDto.from(u);
    }

    public void changePassword(User u, String newPassword) {
        u.setPasswordHash(encoder.encode(newPassword));
        u.setFailedAttempts(0);
        u.setLockedUntil(null);
        refreshTokens.revokeAllForUser(u.getId());
    }

    private void assertCanAuthenticate(User u) {
        if (!u.isEnabled()) {
            throw ApiException.forbidden("This account has been disabled. Contact support.");
        }
        if (u.isLocked()) {
            long mins = Math.max(1, Duration.between(Instant.now(), u.getLockedUntil()).toMinutes() + 1);
            throw ApiException.tooManyRequests("Too many failed attempts. Try again in about " + mins + " minute(s).");
        }
    }

    private void registerFailure(User u) {
        u.setFailedAttempts(u.getFailedAttempts() + 1);
        if (u.getFailedAttempts() >= maxFailed) {
            u.setLockedUntil(Instant.now().plus(lockDuration));
            u.setFailedAttempts(0);
            log.warn("Account {} locked after {} failed attempts", u.getEmail(), maxFailed);
        }
    }

    private AuthResponse success(User u) {
        u.setFailedAttempts(0);
        u.setLockedUntil(null);
        u.setLastLoginAt(Instant.now());
        return issueTokens(u);
    }

    private AuthResponse issueTokens(User u) {
        String access = jwt.generateAccessToken(new AuthenticatedUser(u.getId(), u.getEmail(), u.getName(), u.getRole()));
        RefreshToken rt = new RefreshToken();
        rt.setToken(UUID.randomUUID().toString().replace("-", "") + Long.toHexString(System.nanoTime()));
        rt.setUserId(u.getId());
        rt.setExpiresAt(Instant.now().plus(refreshTtl));
        refreshTokens.save(rt);
        return new AuthResponse(access, rt.getToken(), "Bearer", jwt.accessTtlSeconds(), UserDto.from(u));
    }
}
