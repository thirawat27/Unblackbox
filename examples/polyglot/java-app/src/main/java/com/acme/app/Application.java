package com.acme.app;

import com.acme.app.UserController;

public class Application {
    public static void main(String[] args) {
        String secret = System.getenv("JWT_SECRET");
    }
}
