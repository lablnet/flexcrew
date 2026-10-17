import 'dart:async';

const maxRetries = 3; //@ variable maxRetries end

typedef Listener = void Function(String event); //@ type Listener end

enum Mode { idle, busy } //@ enum Mode end ; variable idle end optional ; variable busy end optional

mixin Logs { //@ class Logs
  void log(String message) => print(message); //@ function log end
} //@end Logs

abstract class Shape { //@ class Shape
  double get area; //@ function area end
  String describe() { //@ function describe
    return '} void fake() {} $area';
  } //@end describe
} //@end Shape

class Circle extends Shape with Logs { //@ class Circle
  final double radius; //@ variable radius end optional
  Circle(this.radius); //@ function Circle end
  Circle.unit() : radius = 1; //@ function unit end

  @override
  double get area => 3.14 * radius * radius; //@ function area end

  static Circle parse(String text) { //@ function parse
    final value = double.parse(text);
    return Circle(value);
  } //@end parse
} //@end Circle

extension Doubling on int { //@ class Doubling
  int get doubled => this * 2; //@ function doubled end
} //@end Doubling

Future<int> loadCount(String path) async { //@ function loadCount
  await Future<void>.delayed(Duration.zero);
  return path.length;
} //@end loadCount

int nextOne() => 2; //@ function nextOne end
