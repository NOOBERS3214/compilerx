import type {Language} from "./languages";

const examples: Record<Language, string> = {
  python3: `# Generate the Fibonacci sequence
import sys

def fibonacci(n):
    a, b = 0, 1
    sequence = []

    for _ in range(n):
        sequence.append(a)
        a, b = b, a + b

    return sequence

n = int(sys.stdin.readline().strip() or 10)
print(f"First {n} Fibonacci numbers:")
print(fibonacci(n))`,
  nodejs: `// Enter a name in the Input panel
const fs = require("node:fs");
const name = fs.readFileSync(0, "utf8").trim() || "world";

function greet(name) {
  return \`Hello, \${name}!\`;
}

console.log(greet(name));`,
  typescript: `// Find the sum of a list of numbers
function sum(numbers: number[]): number {
  return numbers.reduce((a, b) => a + b, 0);
}

const values = [3, 5, 8, 13];
console.log("Total:", sum(values));`,
  java: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner input = new Scanner(System.in);
        String name = input.hasNextLine() ? input.nextLine() : "world";
        System.out.println("Hello, " + name + "!");
    }
}`,
  c: `#include <stdio.h>

int main(void) {
    int n = 5;
    for (int i = 1; i <= n; i++) {
        printf("%d squared is %d\\n", i, i * i);
    }
    return 0;
}`,
  cpp17: `#include <iostream>
#include <string>

int main() {
    std::string name;
    std::getline(std::cin, name);
    if (name.empty()) name = "world";
    std::cout << "Hello, " << name << "!" << std::endl;
    return 0;
}`,
  csharp: `using System;

class Program
{
    static void Main()
    {
        string name = Console.ReadLine() ?? "world";
        Console.WriteLine($"Hello, {name}!");
    }
}`,
  pascal: `program Squares;
var
  i: integer;
begin
  for i := 1 to 5 do
    writeln(i, ' squared is ', i * i);
end.`,
  go: `package main

import "fmt"

func main() {
    for i := 1; i <= 5; i++ {
        fmt.Printf("%d squared is %d\\n", i, i*i)
    }
}`,
  rust: `fn main() {
    let values = [3, 5, 8, 13];
    let total: i32 = values.iter().sum();

    println!("Total: {}", total);
}`,
  php: `<?php
$name = trim((string) fgets(STDIN)) ?: "world";
echo "Hello, $name!\\n";`,
  ruby: `# Enter a name in the Input panel
name = gets.to_s.strip
name = "world" if name.empty?

puts "Hello, #{name}!"`,
};
export function starter(language: Language) {
  return { script: examples[language] + "\n", stdin: "" };
}

// JDoodle can keep a program waiting for input when stdin is empty.
// Supply defaults only for the unmodified samples that read from stdin.
const defaultInputs: Partial<Record<Language, string>> = {
  python3: "10",
  nodejs: "world",
  java: "world",
  cpp17: "world",
  csharp: "world",
  php: "world",
  ruby: "world",
};

export function executionInput(language: Language, script: string, stdin: string) {
  if (stdin !== "" || script !== starter(language).script) return stdin;
  return defaultInputs[language] ?? "";
}
