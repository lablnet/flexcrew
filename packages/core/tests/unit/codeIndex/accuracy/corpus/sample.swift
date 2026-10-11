import Foundation

let maxRetries = 3 //@ variable maxRetries end

typealias Handler = (Int) -> Void //@ type Handler end

protocol Greeter { //@ interface Greeter
    func greet(_ name: String) -> String //@ function greet end
} //@end Greeter

enum Mode: String { //@ enum Mode
    case idle, busy //@ variable idle end optional ; variable busy end optional
    var label: String { rawValue.capitalized } //@ variable label end
} //@end Mode

struct Point { //@ class Point
    var x: Double //@ variable x end optional
    let y: Double //@ variable y end optional

    init(x: Double, y: Double) { //@ function init
        self.x = x
        self.y = y
    } //@end init

    static func origin() -> Point { Point(x: 0, y: 0) } //@ function origin end
} //@end Point

extension String { //@ class String optional
    var doubled: String { self + self } //@ variable doubled end
    func shout() -> String { //@ function shout
        return "} func fake() {}" + uppercased()
    } //@end shout
} //@end String

final class Worker<T>: Greeter { //@ class Worker
    private var items: [T] = [] //@ variable items end optional

    func greet(_ name: String) -> String { //@ function greet
        let text = "hi \(name)"
        return text
    } //@end greet

    deinit { items.removeAll() }
} //@end Worker

func topLevel<T: Comparable>(_ values: [T]) -> T? { //@ function topLevel
    values.max()
} //@end topLevel
