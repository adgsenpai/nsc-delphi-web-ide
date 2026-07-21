unit MainForm;

interface

uses
  Forms, Controls, StdCtrls, ExtCtrls, Dialogs, SysUtils;

type
  TForm1 = class(TForm)
    EditA: TEdit;
    EditB: TEdit;
    LabelResult: TLabel;
    ButtonAdd: TButton;
    ButtonClear: TButton;
    ButtonSubtract: TButton; // New button
    procedure ButtonAddClick(Sender: TObject);
    procedure ButtonClearClick(Sender: TObject);
    procedure ButtonSubtractClick(Sender: TObject); // New event handler
  end;

var
  Form1: TForm1;

implementation

procedure TForm1.ButtonAddClick(Sender: TObject);
var
  a, b: Double;
begin
  a := StrToFloatDef(EditA.Text, 0);
  b := StrToFloatDef(EditB.Text, 0);
  LabelResult.Caption := 'Result: ' + FloatToStr(a + b);
end;

procedure TForm1.ButtonClearClick(Sender: TObject);
begin
  EditA.Text := '';
  EditB.Text := '';
  LabelResult.Caption := 'Result:';
end;

procedure TForm1.ButtonSubtractClick(Sender: TObject); // New method
var
  a, b: Double;
begin
  a := StrToFloatDef(EditA.Text, 0);
  b := StrToFloatDef(EditB.Text, 0);
  LabelResult.Caption := 'Result: ' + FloatToStr(a - b);
end;

end.