package com.acme.app;

@RestController
public class UserController {
    @GetMapping("/users")
    public List<User> listUsers() { return repo.findAll(); }

    @PostMapping("/users")
    public User createUser(@RequestBody User u) { return repo.save(u); }
}
