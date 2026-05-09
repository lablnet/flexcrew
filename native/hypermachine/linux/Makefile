CC ?= gcc
CFLAGS ?= -O2 -Wall -D_GNU_SOURCE

TARGET = kvm-runner

all: $(TARGET)

$(TARGET): kvm-runner.c
	$(CC) $(CFLAGS) kvm-runner.c -o $(TARGET)

install: $(TARGET)
	mkdir -p $(HOME)/.flexcrew/vm/bin
	cp $(TARGET) $(HOME)/.flexcrew/vm/bin/

clean:
	rm -f $(TARGET)

.PHONY: all clean install
