package com.quickbite.common.security;

import com.quickbite.common.model.Role;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtTokenProviderTest {

    private static final String SECRET = "unit-test-secret-unit-test-secret-1234567890";
    private JwtTokenProvider provider;
    private final AuthenticatedUser user = new AuthenticatedUser(7L, "a@b.com", "Asha", Role.RESTAURANT_OWNER);

    @BeforeEach
    void setUp() {
        provider = new JwtTokenProvider(SECRET, Duration.ofMinutes(5));
    }

    @Test
    @DisplayName("round trip keeps identity and role")
    void roundTrip() {
        AuthenticatedUser parsed = provider.parse(provider.generateAccessToken(user));
        assertThat(parsed).isEqualTo(user);
    }

    @Test
    @DisplayName("expired token is reported as TOKEN_EXPIRED")
    void expired() {
        String token = provider.generateAccessToken(user, Instant.now().minus(Duration.ofHours(1)));
        assertThatThrownBy(() -> provider.parse(token))
                .isInstanceOfSatisfying(JwtAuthException.class, e -> assertThat(e.getCode()).isEqualTo("TOKEN_EXPIRED"));
    }

    @Test
    @DisplayName("tampered token is rejected as TOKEN_INVALID")
    void tampered() {
        String token = provider.generateAccessToken(user);
        String bad = token.substring(0, token.length() - 3) + (token.endsWith("aaa") ? "bbb" : "aaa");
        assertThatThrownBy(() -> provider.parse(bad))
                .isInstanceOfSatisfying(JwtAuthException.class, e -> assertThat(e.getCode()).isEqualTo("TOKEN_INVALID"));
    }

    @Test
    @DisplayName("token signed with a different secret is rejected")
    void wrongSecret() {
        JwtTokenProvider other = new JwtTokenProvider("another-secret-another-secret-1234567890!!", Duration.ofMinutes(5));
        assertThatThrownBy(() -> provider.parse(other.generateAccessToken(user))).isInstanceOf(JwtAuthException.class);
    }

    @Test
    @DisplayName("short secrets are refused at startup")
    void shortSecret() {
        assertThatThrownBy(() -> new JwtTokenProvider("short", Duration.ofMinutes(1)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
