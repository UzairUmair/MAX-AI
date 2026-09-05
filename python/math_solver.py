import json
import re
import sys
import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, convert_xor, implicit_multiplication_application

TRANSFORMS = standard_transformations + (convert_xor, implicit_multiplication_application)
SYMBOLS = {name: sp.Symbol(name) for name in "xyzabcnst"}
LOCALS = {
    **SYMBOLS,
    "sin": sp.sin,
    "cos": sp.cos,
    "tan": sp.tan,
    "log": sp.log,
    "ln": sp.log,
    "sqrt": sp.sqrt,
    "exp": sp.exp,
    "pi": sp.pi,
    "E": sp.E,
}
ALLOWED_IDENTIFIERS = set(LOCALS) | {"integrate", "diff", "differentiate", "simplify", "factor", "expand", "solve"}


def normalize_latex(value: str) -> str:
    value = value.strip().replace("$", "")
    value = value.replace("×", "*").replace("÷", "/").replace("−", "-")
    value = value.replace("²", "^2").replace("³", "^3").replace("\\cdot", "*").replace("\\times", "*")
    for _ in range(8):
        updated = re.sub(r"\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}", r"((\1)/(\2))", value)
        if updated == value:
            break
        value = updated
    value = re.sub(r"\\sqrt\s*\{([^{}]+)\}", r"sqrt(\1)", value)
    value = value.replace("\\left", "").replace("\\right", "")
    value = value.replace("{", "(").replace("}", ")")
    value = re.sub(r"\\([a-zA-Z]+)", r"\1", value)
    return value.strip()


def validate(value: str) -> None:
    if not value or len(value) > 2000:
        raise ValueError("Math input is empty or too long")
    if re.search(r"[_\[\]'\";:]", value):
        raise ValueError("Unsupported characters in math input")
    identifiers = set(re.findall(r"[A-Za-z]+", value))
    unsupported = identifiers - ALLOWED_IDENTIFIERS
    if unsupported:
        raise ValueError("Unsupported math identifier: " + ", ".join(sorted(unsupported)))
    if not re.fullmatch(r"[0-9A-Za-z+\-*/^=().,\s]+", value):
        raise ValueError("Unsupported math syntax")


def parse(value: str):
    return parse_expr(value, local_dict=LOCALS, transformations=TRANSFORMS, evaluate=True)


def solve_math(raw: str):
    normalized = normalize_latex(raw)
    validate(normalized)
    lower = normalized.lower()
    steps = []

    derivative_match = re.fullmatch(r"(?:diff|differentiate)\s*\((.+),\s*([xyzabcnst])\s*\)", lower)
    integrate_match = re.fullmatch(r"integrate\s*\((.+),\s*([xyzabcnst])\s*\)", lower)
    if derivative_match:
        expression = parse(derivative_match.group(1))
        variable = SYMBOLS[derivative_match.group(2)]
        result = sp.diff(expression, variable)
        steps = [f"Expression: {sp.sstr(expression)}", f"Differentiate with respect to {variable}", f"Apply derivative rules and simplify: {sp.sstr(result)}"]
        return {"normalized": normalized, "operation": "differentiate", "steps": steps, "result": sp.sstr(result), "latex": sp.latex(result)}
    if integrate_match:
        expression = parse(integrate_match.group(1))
        variable = SYMBOLS[integrate_match.group(2)]
        result = sp.integrate(expression, variable)
        steps = [f"Integrand: {sp.sstr(expression)}", f"Integrate term-by-term with respect to {variable}", f"Antiderivative: {sp.sstr(result)} + C"]
        return {"normalized": normalized, "operation": "integrate", "steps": steps, "result": f"{sp.sstr(result)} + C", "latex": sp.latex(result) + "+C"}
    if "=" in normalized:
        if normalized.count("=") != 1:
            raise ValueError("Use exactly one equals sign")
        left_text, right_text = normalized.split("=", 1)
        left, right = parse(left_text), parse(right_text)
        expression = sp.simplify(left - right)
        symbols = sorted(expression.free_symbols, key=lambda item: item.name)
        if not symbols:
            truth = sp.simplify(left - right) == 0
            return {"normalized": normalized, "operation": "verify", "steps": [f"Compare both sides: {sp.sstr(left)} and {sp.sstr(right)}"], "result": str(bool(truth)), "latex": str(bool(truth))}
        variable = symbols[0]
        factored = sp.factor(expression)
        solutions = sp.solve(sp.Eq(left, right), variable)
        steps.append(f"Original equation: {sp.sstr(left)} = {sp.sstr(right)}")
        steps.append(f"Move everything to one side: {sp.sstr(expression)} = 0")
        if factored != expression:
            steps.append(f"Factor the expression: {sp.sstr(factored)} = 0")
        polynomial = sp.Poly(expression, variable) if expression.is_polynomial(variable) else None
        if polynomial is not None and polynomial.degree() == 2:
            a, b, c = polynomial.all_coeffs()
            discriminant = sp.simplify(b**2 - 4*a*c)
            steps.append(f"Quadratic discriminant: b^2 - 4ac = {sp.sstr(discriminant)}")
            steps.append("Use x = (-b +/- sqrt(b^2 - 4ac)) / (2a)")
        steps.append(f"Solutions: {', '.join(sp.sstr(item) for item in solutions) if solutions else 'No solution found'}")
        return {"normalized": normalized, "operation": "solve", "variable": str(variable), "steps": steps, "result": [sp.sstr(item) for item in solutions], "latex": [sp.latex(item) for item in solutions]}

    expression = parse(normalized)
    simplified = sp.simplify(expression)
    factored = sp.factor(simplified)
    steps = [f"Input expression: {sp.sstr(expression)}", f"Simplify: {sp.sstr(simplified)}"]
    if factored != simplified:
        steps.append(f"Factored form: {sp.sstr(factored)}")
    return {"normalized": normalized, "operation": "simplify", "steps": steps, "result": sp.sstr(simplified), "latex": sp.latex(simplified)}


def main():
    payload = json.load(sys.stdin)
    try:
        print(json.dumps({"ok": True, **solve_math(str(payload.get("expression", "")))}, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
