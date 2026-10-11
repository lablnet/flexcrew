package app.billing;

import java.util.List;

interface Repository<T> { //@ interface Repository
    T find(String id); //@ function find end
    default int count() { return 0; } //@ function count end
} //@end Repository

record Pair(int left, int right) {} //@ class Pair end

enum Mode { //@ enum Mode
    IDLE, BUSY; //@ variable IDLE end optional ; variable BUSY end optional
    boolean active() { return this == BUSY; } //@ function active end
} //@end Mode

@interface Audited {} //@ interface Audited end optional

public class Sample implements Repository<String> { //@ class Sample
    public static final int MAX_RETRIES = 3; //@ variable MAX_RETRIES end
    private final List<String> items; //@ variable items end optional

    public Sample(List<String> items) { //@ function Sample
        this.items = items;
    } //@end Sample

    @Override
    public String find(String id) { //@ function find
        String text = "} void fake() {}";
        for (String item : items) { if (item.equals(id)) { return item; } }
        return text;
    } //@end find

    public static <T> List<T> wrap(T value) { return List.of(value); } //@ function wrap end

    private static class Entry { //@ class Entry
        String key; //@ variable key end optional
    } //@end Entry
} //@end Sample
