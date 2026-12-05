#include <stdio.h>
#include "util.h"

int main(int argc, char **argv) {
    char buf[16];
    strcpy(buf, argv[1]);
    return add(1, 2);
}
