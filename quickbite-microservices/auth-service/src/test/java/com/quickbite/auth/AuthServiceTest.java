package com.quickbite.auth;

import com.quickbite.auth.domain.User;
import com.quickbite.auth.dto.AuthDtos.LoginRequest;
import com.quickbite.auth.dto.AuthDtos.RegisterRequest;
import com.quickbite.auth.repository.RefreshTokenRepository;
import com.quickbite.auth.repository.UserRepository;
import com.quickbite.auth.service.AuthService;
import com.quickbite.common.exception.ApiException;
import com.quickbite.common.model.Role;
import com.quickbite.common.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

import java.time.Duration;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock UserRepository users;
    @Mock RefreshTokenRepository refreshTokens;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(4);
    private AuthService service;

    @BeforeEach
    void setUp() {
        var jwt = new JwtTokenProvider("unit-test-secret-unit-test-secret-1234567890", Duration.ofMinutes(5));
        service = new AuthService(users, refreshTokens, encoder, jwt, 3, 5, 7);
    }

    private User user(String pass) {
        User u = new User();
        u.setName("Asha");
        u.setEmail("asha@qb.com");
        u.setRole(Role.CUSTOMER);
        u.setPasswordHash(encoder.encode(pass));
        return u;
    }

    @Test
    void registerHashesPasswordAndNeverStoresPlainText() {
        when(users.existsByEmailIgnoreCase("new@qb.com")).thenReturn(false);
        var res = service.register(new RegisterRequest("New User", "new@qb.com", "", "Secret123", Role.CUSTOMER));
        assertThat(res.accessToken()).isNotBlank();
        verify(users).save(org.mockito.ArgumentMatchers.argThat(u -> !u.getPasswordHash().equals("Secret123")
                && encoder.matches("Secret123", u.getPasswordHash())));
    }

    @Test
    void registerRejectsAdminRole() {
        assertThatThrownBy(() -> service.register(new RegisterRequest("Evil", "e@qb.com", "", "Secret123", Role.ADMIN)))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
        verify(users, never()).save(any());
    }

    @Test
    void unknownUserAndWrongPasswordGiveTheSameMessage() {
        when(users.findByEmailIgnoreCase("ghost@qb.com")).thenReturn(Optional.empty());
        User u = user("Right123");
        when(users.findByEmailIgnoreCase("asha@qb.com")).thenReturn(Optional.of(u));

        Throwable a = org.assertj.core.api.Assertions.catchThrowable(() -> service.login(new LoginRequest("ghost@qb.com", "x")));
        Throwable b = org.assertj.core.api.Assertions.catchThrowable(() -> service.login(new LoginRequest("asha@qb.com", "Wrong123")));
        assertThat(a).hasMessage(b.getMessage());
    }

    @Test
    void locksAfterConfiguredFailures() {
        User u = user("Right123");
        when(users.findByEmailIgnoreCase("asha@qb.com")).thenReturn(Optional.of(u));
        for (int i = 0; i < 3; i++) {
            assertThatThrownBy(() -> service.login(new LoginRequest("asha@qb.com", "Wrong123"))).isInstanceOf(ApiException.class);
        }
        assertThat(u.isLocked()).isTrue();
        assertThatThrownBy(() -> service.login(new LoginRequest("asha@qb.com", "Right123")))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
    }

    @Test
    void disabledAccountsCannotSignIn() {
        User u = user("Right123");
        u.setEnabled(false);
        when(users.findByEmailIgnoreCase("asha@qb.com")).thenReturn(Optional.of(u));
        assertThatThrownBy(() -> service.login(new LoginRequest("asha@qb.com", "Right123")))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.getStatus()).isEqualTo(HttpStatus.FORBIDDEN));
    }
}
