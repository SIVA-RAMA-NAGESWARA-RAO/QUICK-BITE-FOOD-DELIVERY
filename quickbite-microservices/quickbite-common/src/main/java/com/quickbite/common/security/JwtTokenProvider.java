package com.quickbite.common.security;

import com.quickbite.common.model.Role;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;

/**
 * HS256 JWT issuing + validation. The same secret is shared by auth-service (issuer),
 * api-gateway and every downstream service (validators) so a token is verified twice:
 * at the edge and again inside the service (defence in depth).
 */
public class JwtTokenProvider {

    public static final String ISSUER = "quickbite-auth";

    private final SecretKey key;
    private final Duration accessTtl;

    public JwtTokenProvider(String secret, Duration accessTtl) {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException("quickbite.jwt.secret must be at least 32 bytes (256 bit)");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.accessTtl = accessTtl;
    }

    public String generateAccessToken(AuthenticatedUser user) {
        return generateAccessToken(user, Instant.now());
    }

    /** Visible so tests can mint tokens in the past (expiry scenarios). */
    public String generateAccessToken(AuthenticatedUser user, Instant issuedAt) {
        return Jwts.builder()
                .issuer(ISSUER)
                .subject(String.valueOf(user.userId()))
                .claim("email", user.email())
                .claim("name", user.name())
                .claim("role", user.role().name())
                .issuedAt(Date.from(issuedAt))
                .expiration(Date.from(issuedAt.plus(accessTtl)))
                .signWith(key, Jwts.SIG.HS256)
                .compact();
    }

    public AuthenticatedUser parse(String token) {
        try {
            Claims c = Jwts.parser().verifyWith(key).requireIssuer(ISSUER).build()
                    .parseSignedClaims(token).getPayload();
            return new AuthenticatedUser(Long.valueOf(c.getSubject()), c.get("email", String.class),
                    c.get("name", String.class), Role.valueOf(c.get("role", String.class)));
        } catch (ExpiredJwtException e) {
            throw new JwtAuthException("TOKEN_EXPIRED", "Access token has expired, please sign in again", e);
        } catch (JwtException | IllegalArgumentException e) {
            throw new JwtAuthException("TOKEN_INVALID", "Access token is invalid", e);
        }
    }

    public long accessTtlSeconds() {
        return accessTtl.toSeconds();
    }
}
