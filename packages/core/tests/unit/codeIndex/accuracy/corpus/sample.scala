package app.billing

import scala.collection.mutable

case class User(name: String, age: Int) //@ class User end

trait Marker //@ interface Marker end

sealed trait Shape { //@ interface Shape
  def area: Double //@ function area end
} //@end Shape

object Limits { //@ class Limits
  val MaxRetries = 3 //@ variable MaxRetries end
  def clamp(value: Int): Int = math.min(value, MaxRetries) //@ function clamp end
} //@end Limits

class Circle(radius: Double) extends Shape { //@ class Circle
  private val cache = mutable.Map.empty[String, Double] //@ variable cache end optional

  def area: Double = 3.14 * radius * radius //@ function area end

  def describe(): String = { //@ function describe
    val text = "} def fake() {}"
    text + area
  } //@end describe
} //@end Circle

enum Mode { //@ enum Mode
  case Idle, Busy //@ variable Idle end optional ; variable Busy end optional
} //@end Mode

type Listener = String => Unit //@ type Listener end

def topLevel[T](items: List[T]): Int = { //@ function topLevel
  items.size
} //@end topLevel
