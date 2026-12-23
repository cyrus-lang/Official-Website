export const homeExamplesCodeTabs = [
  { value: "hello", translationKey: "examples.tabs.helloWorld" }
];

export const homeExamplesCodeSnippets: Record<string, string> = {
  main: `import std::mem::arena{ArenaAllocator};
import std::mem::libc{LibcAllocator};
import std::mem{Allocator};
import std::libc{printf};

pub fn main() {
    const allocator: Allocator = dynamic LibcAllocator.new();
    
    var arena = ArenaAllocator.new(allocator, 16);
    defer arena.destroy();

    var x: int32* = arena.alloc(4);
    @assert(x, "allocation failed");

    *x = 10;
    
    printf("x: %d\\n", *x);
}`,
  generics: `import std::libc{printf};

struct Box<T> {
    pub value: T,

    pub fn new(value: T) Self {
        return Self { value };
    }
}

struct Container<T> {
    pub box: Box<T>
}

pub fn main() {
    var container = Container { box: Box.new("Cyrus!") };

    printf("%s\\n", container.box.value);
}`,
  hello: `import std::libc{printf};

pub fn main() {
    printf("Hello, Cyrus!\\n");
}`,
};
