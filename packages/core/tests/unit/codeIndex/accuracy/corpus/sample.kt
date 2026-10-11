package app.billing

import kotlin.math.max

const val MAX_RETRIES = 3 //@ variable MAX_RETRIES end

typealias Listener = (String) -> Unit //@ type Listener end

data class User(val name: String, val age: Int) //@ class User end

enum class Mode { IDLE, BUSY } //@ enum Mode end ; variable IDLE end optional ; variable BUSY end optional

sealed interface Shape { //@ interface Shape
    fun area(): Double //@ function area end
} //@end Shape

object Registry { //@ class Registry
    private val users = mutableListOf<User>() //@ variable users end optional
    fun add(user: User) = users.add(user) //@ function add end
} //@end Registry

class Circle(private val radius: Double) : Shape { //@ class Circle
    val diameter: Double get() = radius * 2 //@ variable diameter end

    override fun area(): Double { //@ function area
        val text = "} fun fake() {}"
        return max(0.0, 3.14 * radius * radius) + text.length * 0
    } //@end area

    companion object {
        fun unit(): Circle = Circle(1.0) //@ function unit end
    }
} //@end Circle

fun String.shout(): String = uppercase() //@ function shout end

suspend fun <T> load(block: () -> T): T { //@ function load
    return block()
} //@end load
