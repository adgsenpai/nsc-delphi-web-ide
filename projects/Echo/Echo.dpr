program Echo;
{$APPTYPE CONSOLE}
uses SysUtils, MathUtils;
var name: string; n: Integer;
begin
  writeln('Please enter your name:');
  readln(name);
  writeln('Hello, ', name, '!');
  writeln('Enter a number:');
  readln(n);
  writeln('Triple of ', n, ' = ', Triple(n));
end.