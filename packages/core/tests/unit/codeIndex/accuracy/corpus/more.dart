import 'package:flutter/material.dart';
export 'src/shapes.dart';

part 'more.g.dart';

final String appName = 'demo'; //@ variable appName end
var counter = 0; //@ variable counter end

abstract interface class Repository<T> { //@ class Repository
  Future<T?> find(int id); //@ function find end
  Stream<T> watch(); //@ function watch end
} //@end Repository

sealed class Result { //@ class Result
  const Result(); //@ function Result end
} //@end Result

final class Ok extends Result { //@ class Ok
  final int value; //@ variable value end optional
  const Ok(this.value); //@ function Ok end
} //@end Ok

class Stack<E> implements Iterable<E> { //@ class Stack
  final List<E> _items = []; //@ variable _items end optional

  Stack(); //@ function Stack end
  Stack.of(Iterable<E> items) { //@ function of
    _items.addAll(items);
  } //@end of
  factory Stack.empty() => Stack<E>(); //@ function empty end

  void push(E item) { //@ function push
    _items.add(item);
  } //@end push

  E pop() => _items.removeLast(); //@ function pop end

  int get length => _items.length; //@ function length end
  set first(E value) { //@ function first
    _items[0] = value;
  } //@end first

  static Stack<int> ofRange(int n) => Stack(); //@ function ofRange end

  @override
  Iterator<E> get iterator => _items.iterator; //@ function iterator end

  operator +(Stack<E> other) => Stack<E>(); //@ function + end optional
} //@end Stack

enum Level { //@ enum Level
  low(1), high(2); //@ variable low end optional ; variable high end optional
  const Level(this.weight); //@ function Level end
  final int weight; //@ variable weight end optional
  bool get isHigh => this == high; //@ function isHigh end
} //@end Level

mixin Walks on Object { //@ class Walks
  void walk() {} //@ function walk end
} //@end Walks

extension StringTools on String { //@ class StringTools
  String shout() => toUpperCase(); //@ function shout end
} //@end StringTools

typedef Json = Map<String, Object?>; //@ type Json end

Future<void> main() async { //@ function main
  runApp(const MyApp());
} //@end main

T identity<T>(T value) => value; //@ function identity end
