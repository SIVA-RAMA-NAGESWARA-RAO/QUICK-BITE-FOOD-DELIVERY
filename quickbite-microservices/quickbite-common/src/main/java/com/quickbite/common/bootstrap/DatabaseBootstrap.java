package com.quickbite.common.bootstrap;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * "One click Postgres": before the DataSource starts, connect to the maintenance database and create the
 * target database (default: quickbite) when it does not exist. All the user has to do is have PostgreSQL running.
 * Silently skipped for non-PostgreSQL URLs (H2 in tests) and never prevents startup.
 */
public class DatabaseBootstrap implements EnvironmentPostProcessor, Ordered {

    private static final Pattern URL = Pattern.compile("^jdbc:postgresql://([^/:?]+)(?::(\\d+))?/([^?]+)(\\?.*)?$");

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment env, SpringApplication app) {
        String url = env.getProperty("spring.datasource.url");
        if (url == null) return;
        Matcher m = URL.matcher(url);
        if (!m.matches()) return;
        String host = m.group(1);
        String port = m.group(2) == null ? "5432" : m.group(2);
        String db = m.group(3);
        String user = env.getProperty("spring.datasource.username", "postgres");
        String pass = env.getProperty("spring.datasource.password", "postgres");
        if (!db.matches("[A-Za-z0-9_]+")) return;

        String admin = "jdbc:postgresql://" + host + ":" + port + "/postgres";
        try (Connection c = DriverManager.getConnection(admin, user, pass)) {
            try (PreparedStatement ps = c.prepareStatement("SELECT 1 FROM pg_database WHERE datname = ?")) {
                ps.setString(1, db);
                try (ResultSet rs = ps.executeQuery()) {
                    if (rs.next()) return;
                }
            }
            try (Statement st = c.createStatement()) {
                st.execute("CREATE DATABASE " + db);
                System.out.println("[QuickBite] Created PostgreSQL database '" + db + "' on " + host + ":" + port);
            }
        } catch (Exception e) {
            System.err.println("[QuickBite] Could not auto-create database '" + db + "' (" + e.getMessage()
                    + "). Make sure PostgreSQL is running on " + host + ":" + port + " and the credentials are correct.");
        }
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }
}
