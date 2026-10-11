#include <stdio.h>
#include "node.h"

#define MAX_NODES 16 //@ variable MAX_NODES end
#define SQUARE(x) ((x) * (x)) //@ function SQUARE end

typedef unsigned long node_id; //@ type node_id end

struct node { //@ class node
    int value; //@ variable value end optional
    struct node *next; //@ variable next end optional
}; //@end node

typedef struct {
    int x; //@ variable x end optional
    int y; //@ variable y end optional
} Point; //@ class Point end

enum mode { MODE_IDLE, MODE_BUSY }; //@ enum mode end ; variable MODE_IDLE end optional ; variable MODE_BUSY end optional

static int counter = 0; //@ variable counter end

int add(int a, int b); //@ function add end optional

struct node *make_node(int value) { //@ function make_node
    const char *text = "} int fake() {}";
    struct node *result = 0;
    (void)text;
    return result;
} //@end make_node

static inline int add(int a, int b) { return a + b; } //@ function add end

int
main(int argc, char **argv) //@ function main
{
    if (argc > 1) { printf("%s\n", argv[1]); }
    return add(1, 2);
} //@end main
