library(R6)
require(stats)
suppressPackageStartupMessages(library(dplyr))

DEFAULT_TAX <- 0.2 #@ variable DEFAULT_TAX end
config = list(a = 1) #@ variable config end

add <- function(x, y = 1) x + y #@ function add end

odd_name <- function() { #@ function odd_name
  TRUE
} #@end odd_name

compose <<- function(f, g) { #@ function compose
  function(x) g(f(x))
} #@end compose

Account <- R6Class("Account", #@ class Account
  public = list(
    balance = 0,
    deposit = function(x) { #@ function deposit optional
      self$balance <- self$balance + x
      invisible(self)
    } #@end deposit
  )
) #@end Account

setClass("Person", representation(name = "character"))

Person <- setClass("Employee", #@ class Person optional
  representation(salary = "numeric")
) #@end Person

summary.account <- function(object, ...) { #@ function summary.account
  cat("balance", object$balance, "\n")
} #@end summary.account

helper <- function() { #@ function helper
  inner <- function() 1
  inner()
} #@end helper
