package com.quickbite.common.security;

/** Thrown when a token cannot be trusted. {@code code} is TOKEN_EXPIRED or TOKEN_INVALID. */
public class JwtAuthException extends RuntimeException {

    private final String code;

    public JwtAuthException(String code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
    }

    public String getCode() {
        return code;
    }
}
