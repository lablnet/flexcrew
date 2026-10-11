library(stats)

MAX_RETRIES <- 3 #@ variable MAX_RETRIES end

greet <- function(name) { #@ function greet
  paste("} fake <- function() {}", name)
} #@end greet

next_one <- function() 2 #@ function next_one end

total_due = function(invoices, tax = 0.2) { #@ function total_due
  subtotal <- sum(invoices)
  subtotal * (1 + tax)
} #@end total_due

Invoice <- setRefClass("Invoice", #@ class Invoice
  fields = list(total = "numeric"),
  methods = list(
    describe = function() { #@ function describe optional
      paste("Invoice", total)
    } #@end describe
  )
) #@end Invoice

print.invoice <- function(x, ...) { #@ function print.invoice
  cat("invoice\n")
} #@end print.invoice
