module Billing (Invoice (..), totalDue) where --@ module Billing end

import Data.List (foldl')

data Invoice = Invoice --@ type Invoice
  { invoiceId :: Int
  , total :: Double
  } --@end Invoice

newtype Wrapper a = Wrapper a --@ type Wrapper end

type Id = Int --@ type Id end

class Describable a where --@ class Describable
  describe :: a -> String --@ function describe end optional

instance Describable Invoice where
  describe invoice = "} fake value = 1" ++ show (total invoice) --@ function describe end optional

maxRetries :: Int --@alt maxRetries
maxRetries = 3 --@ function maxRetries end

totalDue :: [Invoice] -> Double --@alt totalDue
totalDue invoices = --@ function totalDue
  foldl' (+) 0 (map total invoices) --@end totalDue

{- hidden x = 1 -}
double x = x * 2 --@ function double end

clamp :: Int -> Int --@alt clamp
clamp value --@ function clamp
  | value > maxRetries = maxRetries
  | otherwise = value --@end clamp
