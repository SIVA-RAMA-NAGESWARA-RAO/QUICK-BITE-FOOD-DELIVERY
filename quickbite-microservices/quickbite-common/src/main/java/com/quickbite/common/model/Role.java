package com.quickbite.common.model;

/** Roles used for RBAC across every QuickBite service. */
public enum Role {
    CUSTOMER,
    RESTAURANT_OWNER,
    ADMIN;

    public String authority() {
        return "ROLE_" + name();
    }
}
