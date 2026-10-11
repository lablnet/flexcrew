local json = require("json") --@ variable json end optional

local MAX_RETRIES = 3 --@ variable MAX_RETRIES end

local M = {} --@ variable M end optional

--[==[ function hidden() end ]==]

function M.greet(name) --@ function greet
  if name then
    return "end function fake" .. name
  end
  return [[function also_fake() end]]
end --@end greet

function M:describe() --@ function describe
  return json.encode(self)
end --@end describe

local function helper(value) --@ function helper
  for i = 1, value do
    if i > 2 then break end
  end
  return value
end --@end helper

M.double = function(value) --@ function double
  return value * 2
end --@end double

local triple = function(value) return value * 3 end --@ function triple end

function next_one() --@ function next_one
  repeat local done = true until done
  return 2
end --@end next_one

return M
