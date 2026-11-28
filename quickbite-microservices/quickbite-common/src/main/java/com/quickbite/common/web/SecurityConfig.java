package com.quickbite.common.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.dto.ApiResponse;
import com.quickbite.common.security.JwtAuthException;
import com.quickbite.common.security.JwtTokenProvider;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

import java.io.IOException;
import java.time.Duration;
import java.util.List;

/**
 * Shared stateless JWT security used by every servlet based microservice.
 * Services only declare which paths are public through properties:
 * <ul>
 *   <li>quickbite.security.public-paths - any HTTP method</li>
 *   <li>quickbite.security.public-get-paths - GET only</li>
 * </ul>
 * Everything else requires a valid token; fine grained RBAC is enforced with @PreAuthorize.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    @Bean
    public JwtTokenProvider jwtTokenProvider(@Value("${quickbite.jwt.secret}") String secret,
                                             @Value("${quickbite.jwt.access-ttl-minutes:30}") long minutes) {
        return new JwtTokenProvider(secret, Duration.ofMinutes(minutes));
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http, JwtTokenProvider tokenProvider, ObjectMapper mapper,
                                                   @Value("${quickbite.security.public-paths:}") String[] publicPaths,
                                                   @Value("${quickbite.security.public-get-paths:}") String[] publicGetPaths,
                                                   @Value("${quickbite.instance-path:/api/_instance}") String instancePath)
            throws Exception {
        http.csrf(c -> c.disable())
                .cors(c -> {
                })
                .httpBasic(b -> b.disable())
                .formLogin(f -> f.disable())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((req, res, ex) -> writeError(mapper, req, res, 401, errorCode(req),
                                errorMessage(req)))
                        .accessDeniedHandler((req, res, ex) -> writeError(mapper, req, res, 403, "FORBIDDEN",
                                "You do not have permission to perform this action")))
                .authorizeHttpRequests(a -> {
                    a.requestMatchers("/actuator/health/**", "/actuator/info", instancePath, "/error").permitAll();
                    a.requestMatchers(HttpMethod.OPTIONS, "/**").permitAll();
                    for (String p : publicPaths) {
                        if (!p.isBlank()) a.requestMatchers(p.trim()).permitAll();
                    }
                    for (String p : publicGetPaths) {
                        if (!p.isBlank()) a.requestMatchers(HttpMethod.GET, p.trim()).permitAll();
                    }
                    a.anyRequest().authenticated();
                })
                .addFilterBefore(new JwtAuthenticationFilter(tokenProvider), UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    private static String errorCode(HttpServletRequest req) {
        Object e = req.getAttribute(JwtAuthenticationFilter.ERROR_ATTRIBUTE);
        return e instanceof JwtAuthException j ? j.getCode() : "UNAUTHORIZED";
    }

    private static String errorMessage(HttpServletRequest req) {
        Object e = req.getAttribute(JwtAuthenticationFilter.ERROR_ATTRIBUTE);
        return e instanceof JwtAuthException j ? j.getMessage() : "Authentication required - send 'Authorization: Bearer <token>'";
    }

    private static void writeError(ObjectMapper mapper, HttpServletRequest req, HttpServletResponse res, int status,
                                   String code, String message) throws IOException {
        res.setStatus(status);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        mapper.writeValue(res.getOutputStream(), ApiResponse.error(code, message, req.getRequestURI(), List.of()));
    }
}
