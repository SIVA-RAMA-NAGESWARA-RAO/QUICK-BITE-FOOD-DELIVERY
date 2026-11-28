package com.quickbite.common.web;

import com.quickbite.common.exception.ApiException;
import com.quickbite.common.security.AuthenticatedUser;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

/** Static access to the caller identity set by {@link JwtAuthenticationFilter}. */
public final class CurrentUser {

    private CurrentUser() {
    }

    public static AuthenticatedUser require() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        if (a != null && a.getPrincipal() instanceof AuthenticatedUser u) {
            return u;
        }
        throw ApiException.unauthorized("Authentication required");
    }
}
