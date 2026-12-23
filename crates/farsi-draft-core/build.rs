fn main() {
    println!("cargo:rerun-if-changed=templates/script.typ");
    println!("cargo:rerun-if-changed=../../assets/fonts/ttf");
}
