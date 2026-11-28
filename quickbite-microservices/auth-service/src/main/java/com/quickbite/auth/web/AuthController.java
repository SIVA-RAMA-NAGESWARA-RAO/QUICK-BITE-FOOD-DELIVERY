package com.quickbite.auth.web;

import com.quickbite.auth.dto.AuthDtos.*;
import com.quickbite.auth.service.AuthService;
import com.quickbite.auth.service.OtpService;
import com.quickbite.common.dto.ApiResponse;
import com.quickbite.common.dto.PageResponse;
import com.quickbite.common.web.CurrentUser;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService auth;
    private final OtpService otp;

    public AuthController(AuthService auth, OtpService otp) {
        this.auth = auth;
        this.otp = otp;
    }

    @PostMapping("/register")
    public ResponseEntity<ApiResponse<AuthResponse>> register(@Valid @RequestBody RegisterRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.ok("Account created", auth.register(req)));
    }

    @PostMapping("/login")
    public ApiResponse<AuthResponse> login(@Valid @RequestBody LoginRequest req) {
        return ApiResponse.ok("Signed in", auth.login(req));
    }

    @PostMapping("/otp/request")
    public ApiResponse<OtpResponse> requestOtp(@Valid @RequestBody OtpRequest req) {
        OtpResponse r = otp.request(req.email(), req.purpose());
        return ApiResponse.ok(r.message(), r);
    }

    @PostMapping("/otp/verify")
    public ApiResponse<AuthResponse> verifyOtp(@Valid @RequestBody OtpVerifyRequest req) {
        return ApiResponse.ok("Signed in with OTP", otp.verifyLogin(req.email(), req.otp()));
    }

    @PostMapping("/password/reset")
    public ApiResponse<Void> reset(@Valid @RequestBody PasswordResetRequest req) {
        otp.resetPassword(req.email(), req.otp(), req.newPassword());
        return ApiResponse.ok("Password updated. Please sign in with your new password.", null);
    }

    @PostMapping("/refresh")
    public ApiResponse<AuthResponse> refresh(@Valid @RequestBody RefreshRequest req) {
        return ApiResponse.ok("Token refreshed", auth.refresh(req.refreshToken()));
    }

    @PostMapping("/logout")
    public ApiResponse<Void> logout(@Valid @RequestBody RefreshRequest req) {
        auth.logout(req.refreshToken());
        return ApiResponse.ok("Signed out", null);
    }

    @GetMapping("/me")
    public ApiResponse<UserDto> me() {
        return ApiResponse.ok(auth.me(CurrentUser.require().userId()));
    }

    // ---- ADMIN only -------------------------------------------------------------------------------------------

    @GetMapping("/users")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<PageResponse<UserDto>> users(@RequestParam(required = false) String q,
                                                    @RequestParam(defaultValue = "0") int page,
                                                    @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.ok(auth.listUsers(q, page, size));
    }

    @PatchMapping("/users/{id}/status")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<UserDto> setStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest req) {
        return ApiResponse.ok(req.enabled() ? "User enabled" : "User disabled",
                auth.setEnabled(id, req.enabled(), CurrentUser.require()));
    }
}
