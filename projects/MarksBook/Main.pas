unit Main;
interface
uses Forms, Controls, StdCtrls, Grids, SysUtils, Classes;
type
  TForm1 = class(TForm)
    Grid: TDBGrid;
    procedure Form1Create(Sender: TObject);
  end;
var Form1: TForm1;
implementation
procedure TForm1.Form1Create(Sender: TObject);
var f: TextFile;
begin
  AssignFile(f, ExtractFilePath(ParamStr(0))+'marks.csv'); Rewrite(f);
  writeln(f,'Name,Grade,Mark');
  writeln(f,'Ashlin,12,95');
  writeln(f,'Thabo,11,88');
  CloseFile(f);
  Grid.LoadFromFile(ExtractFilePath(ParamStr(0))+'marks.csv');
end;
end.
