require 'json'

module Billing #@ module Billing
  TAX_RATE = 0.2 #@ variable TAX_RATE end

  class Invoice < Base #@ class Invoice
    attr_reader :total #@ variable total end optional
    include Comparable

    def initialize(total) #@ function initialize
      @total = total
    end #@end initialize

    def paid? = @paid #@ function paid? end

    def self.build(total) #@ function build
      new(total) if total
    end #@end build

    def summary #@ function summary
      text = <<~TEXT
        end def fake
      TEXT
      kind = :end
      "#{kind} #{text}"
    end #@end summary

    private

    def each_line #@ function each_line
      lines.each do |line|
        yield line unless line.empty?
      end
    end #@end each_line
  end #@end Invoice

  def self.total_due(invoices) #@ function total_due
    invoices.sum { |invoice| invoice.total }
  end #@end total_due
end #@end Billing
