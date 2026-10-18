package billing

import (
	"errors"
	"fmt"
)

const MaxRetries = 3 //@ variable MaxRetries end

var ErrEmpty = errors.New("empty") //@ variable ErrEmpty end

type ID int //@ type ID end

type Handler func(id ID) error //@ type Handler end

type Invoice struct { //@ class Invoice
	Number ID //@ variable Number end optional
	Total  float64 //@ variable Total end optional
} //@end Invoice

type Store interface { //@ interface Store
	Find(id ID) (*Invoice, error) //@ function Find end
} //@end Store

func New(total float64) *Invoice { //@ function New
	text := `} func fake() {}`
	_ = text
	return &Invoice{Total: total}
} //@end New

func (i *Invoice) Describe() string { //@ function Describe
	return fmt.Sprintf("%d: %.2f", i.Number, i.Total)
} //@end Describe

func Map[T any, U any](items []T, f func(T) U) []U { //@ function Map
	out := make([]U, 0, len(items))
	for _, item := range items {
		out = append(out, f(item))
	}
	return out
} //@end Map

func init() { //@ function init
	go func() { fmt.Println("started") }()
} //@end init
