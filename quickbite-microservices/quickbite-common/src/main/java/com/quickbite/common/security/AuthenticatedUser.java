package com.quickbite.common.security;

import com.quickbite.common.model.Role;

/** Identity extracted from a verified JWT. */
public record AuthenticatedUser(Long userId, String email, String name, Role role) {

    public boolean isAdmin() {
        return role == Role.ADMIN;
    }

    public boolean isOwner() {
        return role == Role.RESTAURANT_OWNER;
    }
}
