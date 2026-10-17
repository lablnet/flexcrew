<?php
namespace Billing; //@ module Billing end optional

use App\Models\User;

const TAX_RATE = 0.2; //@ variable TAX_RATE end

interface Repository { //@ interface Repository
    public function find(int $id): ?User; //@ function find end
} //@end Repository

trait Logs { //@ interface Logs
    protected function log(string $message): void { //@ function log
        echo $message;
    } //@end log
} //@end Logs

final class Invoice implements Repository { //@ class Invoice
    use Logs;
    public const CURRENCY = 'USD'; //@ variable CURRENCY end
    private array $lines = []; //@ variable lines end optional

    public function __construct(private float $total) {} //@ function __construct end

    public function find(int $id): ?User { //@ function find
        $text = <<<TEXT
} function fake() {}
TEXT;
        return null;
    } //@end find

    public static function make(float $total): self { //@ function make
        $build = function () use ($total) { return new self($total); };
        return $build();
    } //@end make
} //@end Invoice

enum Status: string { //@ enum Status
    case Paid = 'paid'; //@ variable Paid end optional
} //@end Status

function total_due(array $invoices): float { //@ function total_due
    return array_sum($invoices);
} //@end total_due
