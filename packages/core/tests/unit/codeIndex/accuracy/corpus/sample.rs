use std::collections::HashMap;

pub const MAX_RETRIES: u32 = 3; //@ variable MAX_RETRIES end
static GREETING: &str = "} fn fake() {}"; //@ variable GREETING end

pub type Id = u64; //@ type Id end

pub struct Point(pub i32, pub i32); //@ class Point end
pub struct Unit; //@ class Unit end

#[derive(Debug)]
pub struct User { //@ class User
    pub name: String, //@ variable name end optional
    id: Id, //@ variable id end optional
} //@end User

pub enum Mode { //@ enum Mode
    Idle, //@ variable Idle end optional
    Busy { since: u64 }, //@ variable Busy end optional
} //@end Mode

pub trait Greeter { //@ interface Greeter
    fn greet(&self) -> String; //@ function greet end
    fn loud(&self) -> String { //@ function loud
        self.greet().to_uppercase()
    } //@end loud
} //@end Greeter

impl User {
    pub fn new(name: &str) -> Self { //@ function new
        let text = r#"} fn hidden() {}"#;
        User { name: format!("{}{}", text, name), id: 0 }
    } //@end new

    pub fn borrow<'a>(&'a self) -> &'a str { &self.name } //@ function borrow end
}

impl Greeter for User {
    fn greet(&self) -> String { //@ function greet
        self.name.clone()
    } //@end greet
}

pub mod util { //@ module util
    pub fn double(value: i32) -> i32 { value * 2 } //@ function double end
} //@end util

macro_rules! square { //@ function square
    ($x:expr) => { $x * $x };
} //@end square

pub async fn load(map: &HashMap<String, Id>) -> usize { //@ function load
    map.len()
} //@end load
