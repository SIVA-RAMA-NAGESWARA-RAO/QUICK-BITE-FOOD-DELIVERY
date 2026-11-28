package com.quickbite.auth.dto;

import com.quickbite.auth.domain.OtpToken;
import com.quickbite.auth.domain.User;
import com.quickbite.common.model.Role;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;

/** Request / response contracts of the auth-service. */
public final class AuthDtos {

    private AuthDtos() {
    }

    public static final String PASSWORD_RULE = "^(?=.*[A-Za-z])(?=.*\\d).{8,64}$";

    public record RegisterRequest(
            @NotBlank @Size(min = 2, max = 100) String name,
            @NotBlank @Email @Size(max = 160) String email,
            @Pattern(regexp = "^$|^[+0-9][0-9 \\-]{7,17}$", message = "must be a valid phone number") String phone,
            @NotBlank @Pattern(regexp = PASSWORD_RULE, message = "must be 8-64 chars with at least one letter and one digit") String password,
            @NotNull Role role) {
    }

    public record LoginRequest(@NotBlank @Email String email, @NotBlank String password) {
    }

    public record OtpRequest(@NotBlank @Email String email, OtpToken.Purpose purpose) {
    }

    public record OtpVerifyRequest(@NotBlank @Email String email, @NotBlank @Pattern(regexp = "^\\d{6}$", message = "must be 6 digits") String otp) {
    }

    public record PasswordResetRequest(
            @NotBlank @Email String email,
            @NotBlank @Pattern(regexp = "^\\d{6}$", message = "must be 6 digits") String otp,
            @NotBlank @Pattern(regexp = PASSWORD_RULE, message = "must be 8-64 chars with at least one letter and one digit") String newPassword) {
    }

    public record RefreshRequest(@NotBlank String refreshToken) {
    }

    public record StatusRequest(@NotNull Boolean enabled) {
    }

    public record OtpResponse(String message, long expiresInSeconds, String devOtp) {
    }

    public record UserDto(Long id, String name, String email, String phone, Role role, boolean enabled,
                          Instant createdAt, Instant lastLoginAt) {
        public static UserDto from(User u) {
            return new UserDto(u.getId(), u.getName(), u.getEmail(), u.getPhone(), u.getRole(), u.isEnabled(),
                    u.getCreatedAt(), u.getLastLoginAt());
        }
    }

    public record AuthResponse(String accessToken, String refreshToken, String tokenType, long expiresInSeconds,
                               UserDto user) {
    }
}
