"""Numeric expressions only: no eval/exec, imports, attributes or subscripts."""
import ast, json, math, statistics, sys
try:
    request=json.load(sys.stdin)
    expression=request['expression']
    if not isinstance(expression,str) or not 0<len(expression)<=1000:
        raise ValueError('Use a numeric expression of up to 1000 characters.')
    tree=ast.parse(expression,mode='eval')
    if sum(1 for _ in ast.walk(tree))>500:
        raise ValueError('Expression is too complex.')
    funcs={name:getattr(math,name) for name in ['sqrt','sin','cos','tan','asin','acos','atan','atan2','log','log10','log2','exp','floor','ceil','degrees','radians','hypot','comb','perm','factorial']}
    funcs.update(abs=abs,round=round,sum=sum,min=min,max=max,mean=statistics.mean,median=statistics.median,stdev=statistics.stdev,pstdev=statistics.pstdev)
    def numeric(value):
        if isinstance(value,bool) or not isinstance(value,(int,float)) or abs(value)>1e100 or not math.isfinite(value):
            raise ValueError('Result is outside the supported finite numeric range.')
        return value
    def visit(node):
        if isinstance(node,ast.Constant): return numeric(node.value)
        if isinstance(node,ast.Name) and node.id in ['pi','e','tau']: return getattr(math,node.id)
        if isinstance(node,(ast.List,ast.Tuple)) and len(node.elts)<=100: return [visit(v) for v in node.elts]
        if isinstance(node,ast.UnaryOp) and isinstance(node.op,(ast.UAdd,ast.USub)):
            v=numeric(visit(node.operand));return numeric(v if isinstance(node.op,ast.UAdd) else -v)
        if isinstance(node,ast.BinOp):
            a,b=numeric(visit(node.left)),numeric(visit(node.right))
            if isinstance(node.op,ast.Pow):
                if abs(b)>1000: raise ValueError('Exponent exceeds 1000.')
                value=a**b
            elif isinstance(node.op,ast.Add): value=a+b
            elif isinstance(node.op,ast.Sub): value=a-b
            elif isinstance(node.op,ast.Mult): value=a*b
            elif isinstance(node.op,ast.Div): value=a/b
            elif isinstance(node.op,ast.FloorDiv): value=a//b
            elif isinstance(node.op,ast.Mod): value=a%b
            else: raise ValueError('Unsupported operator.')
            return numeric(value)
        if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id in funcs and not node.keywords and len(node.args)<=100:
            args=[visit(a) for a in node.args]
            if node.func.id in ['factorial','comb','perm'] and any(not isinstance(v,int) or v<0 or v>500 for v in args):
                raise ValueError('Combinatorial arguments must be integers from 0 to 500.')
            return numeric(funcs[node.func.id](*args))
        raise ValueError('Use numeric arithmetic and supported math functions only.')
    value=numeric(visit(tree.body))
    print(json.dumps({'expression':expression,'result':value,'note':'Numerical calculation; verify the mathematical model and units separately.'}))
except Exception as error:
    print(json.dumps({'error':str(error)[:300]}))
