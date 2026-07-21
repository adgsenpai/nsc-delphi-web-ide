{
  NSC Delphi Web IDE - mini VCL shim
  Forms: TForm, TApplication and a runtime text-DFM loader.

  When a TForm descendant is created it looks for a .dfm file next to the
  executable whose root object type matches the form's class name
  (e.g. "object Form1: TForm1"), then builds the control tree with the Win32
  API. Fields (Button1: TButton) are wired via TObject.FieldAddress and event
  handlers via TObject.MethodAddress - the same RTTI mechanism the real VCL
  streaming system uses.
}
unit Forms;

{$MODE DELPHI}
{$H+}

interface

uses Windows, Messages, Classes, SysUtils, Controls;

type
  TForm = class(TWinControl)
  private
    FOnCreate: TNotifyEvent;
    FClientWidth, FClientHeight: Integer;
    FDFMLoaded: Boolean;
  public
    constructor Create(AOwner: TComponent); override;
    procedure CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer); override;
    procedure SetProp(const PropName, RawValue: string); override;
    procedure SetEventProp(const PropName, MethodName: string); override;
    procedure Show;
    procedure Close;
    procedure DoCreate;
    property ClientWidth: Integer read FClientWidth write FClientWidth;
    property ClientHeight: Integer read FClientHeight write FClientHeight;
    property OnCreate: TNotifyEvent read FOnCreate write FOnCreate;
  end;

  TFormClass = class of TForm;

  TApplication = class
  private
    FMainForm: TForm;
    FTitle: string;
  public
    procedure Initialize;
    procedure CreateForm(InstanceClass: TFormClass; var Reference);
    procedure Run;
    property MainForm: TForm read FMainForm;
    property Title: string read FTitle write FTitle;
  end;

var
  Application: TApplication;

procedure LoadFormFromDFM(Form: TForm);

implementation

const
  FormClassName = 'NSCDelphiFormClass';

var
  FormClassRegistered: Boolean = False;

{ ---------- window procedure ---------- }

function FormWndProc(Wnd: HWND; Msg: UINT; wParam: WPARAM; lParam: LPARAM): LRESULT; stdcall;
var
  Obj: TObject;
begin
  case Msg of
    WM_COMMAND:
      if lParam <> 0 then
      begin
        Obj := TObject(PtrInt(GetWindowLong(HWND(lParam), GWL_USERDATA)));
        if Obj is TControl then
          TControl(Obj).HandleCommand(Word(wParam shr 16));
        Exit(0);
      end;
    WM_CTLCOLORSTATIC:
      begin
        SetBkMode(HDC(wParam), TRANSPARENT);
        Exit(LRESULT(GetSysColorBrush(COLOR_BTNFACE)));
      end;
    WM_CLOSE:
      begin
        DestroyWindow(Wnd);
        Exit(0);
      end;
    WM_DESTROY:
      begin
        Obj := TObject(PtrInt(GetWindowLong(Wnd, GWL_USERDATA)));
        { Quit when the main form closes. MainForm is still nil while the
          startup form's OnCreate runs, so treat a nil MainForm as "this is
          the main form" to avoid hanging if the form closes itself early. }
        if (Application <> nil) and
           ((Application.MainForm = nil) or (Obj = Application.MainForm)) then
          PostQuitMessage(0);
        Exit(0);
      end;
  end;
  Result := DefWindowProc(Wnd, Msg, wParam, lParam);
end;

procedure EnsureFormClass;
var
  wc: TWndClass;
begin
  if FormClassRegistered then Exit;
  FillChar(wc, SizeOf(wc), 0);
  wc.style := CS_HREDRAW or CS_VREDRAW;
  wc.lpfnWndProc := @FormWndProc;
  wc.hInstance := hInstance;
  wc.hIcon := LoadIcon(0, IDI_APPLICATION);
  wc.hCursor := LoadCursor(0, IDC_ARROW);
  wc.hbrBackground := GetSysColorBrush(COLOR_BTNFACE);
  wc.lpszClassName := FormClassName;
  Windows.RegisterClass(wc); { disambiguate from Classes.RegisterClass }
  FormClassRegistered := True;
end;

{ ---------- DFM text parser ---------- }

{ Decodes a Pascal string literal expression: 'abc', 'it''s', #13, 'a'#9'b' ... }
function DecodePascalString(const S: string): string;
var
  i, n: Integer;
  Code: string;
begin
  Result := '';
  i := 1;
  n := Length(S);
  while i <= n do
  begin
    if S[i] = '''' then
    begin
      Inc(i);
      while i <= n do
      begin
        if S[i] = '''' then
        begin
          if (i < n) and (S[i + 1] = '''') then
          begin
            Result := Result + '''';
            Inc(i, 2);
          end
          else
          begin
            Inc(i);
            Break;
          end;
        end
        else
        begin
          Result := Result + S[i];
          Inc(i);
        end;
      end;
    end
    else if S[i] = '#' then
    begin
      Inc(i);
      Code := '';
      while (i <= n) and (S[i] in ['0'..'9']) do
      begin
        Code := Code + S[i];
        Inc(i);
      end;
      if Code <> '' then
        Result := Result + Chr(StrToIntDef(Code, 32) and $FF);
    end
    else
      Inc(i); { skip '+', whitespace between fragments }
  end;
end;

function IsStringValue(const S: string): Boolean;
begin
  Result := (S <> '') and ((S[1] = '''') or (S[1] = '#'));
end;

type
  TDFMReader = class
  public
    Lines: TStringList;
    Index: Integer;
    Form: TForm;
    function CurrentLine: string;
    procedure ParseObjectBody(Target: TControl; Container: TWinControl);
    function ReadValue(const FirstPart: string): string;
  end;

function TDFMReader.CurrentLine: string;
begin
  if Index < Lines.Count then
    Result := Trim(Lines[Index])
  else
    Result := '';
end;

{ Reads a property value, consuming continuation lines for multi-line strings,
  string lists in parentheses, angle-bracket collections and brace blobs. }
function TDFMReader.ReadValue(const FirstPart: string): string;
var
  V, L, Item: string;
  Parts: TStringList;
begin
  V := Trim(FirstPart);

  { string list: Lines.Strings = ( 'a' 'b' ) -> items joined with CRLF }
  if V = '(' then
  begin
    Parts := TStringList.Create;
    try
      Inc(Index);
      while Index < Lines.Count do
      begin
        L := CurrentLine;
        if L = ')' then Break;
        if Copy(L, Length(L), 1) = ')' then
        begin
          Item := Trim(Copy(L, 1, Length(L) - 1));
          if Item <> '' then Parts.Add(DecodePascalString(Item));
          Break;
        end;
        if IsStringValue(L) then
          Parts.Add(DecodePascalString(L));
        Inc(Index);
      end;
      Result := Parts.Text;
      { TStringList.Text appends a trailing line break - remove it }
      while (Result <> '') and (Result[Length(Result)] in [#13, #10]) do
        SetLength(Result, Length(Result) - 1);
    finally
      Parts.Free;
    end;
    Exit;
  end;

  { binary blob in braces (e.g. Picture.Data) -> skipped }
  if V = '{' then
  begin
    while (Index < Lines.Count) and (Copy(CurrentLine, Length(CurrentLine), 1) <> '}') do
      Inc(Index);
    Exit('');
  end;

  { collection: Columns = < item ... end > -> skipped }
  if V = '<' then
  begin
    while (Index < Lines.Count) and (CurrentLine <> '>') and
          (Copy(CurrentLine, Length(CurrentLine), 1) <> '>') do
      Inc(Index);
    Exit('');
  end;

  { multi-line string: fragments end with '+' until the last line }
  if IsStringValue(V) then
  begin
    while (V <> '') and (V[Length(V)] = '+') and (Index + 1 < Lines.Count) do
    begin
      Inc(Index);
      V := V + Trim(Lines[Index]);
    end;
    Exit(DecodePascalString(V));
  end;

  Result := V; { number / True / False / identifier / [set] }
end;

procedure TDFMReader.ParseObjectBody(Target: TControl; Container: TWinControl);
var
  L, ChildName, ChildType, PropName, RawVal: string;
  P: Integer;
  Child: TControl;
  FieldPtr: Pointer;
begin
  while Index < Lines.Count do
  begin
    L := CurrentLine;
    Inc(Index);
    if L = '' then Continue;
    if SameText(L, 'end') then Exit;

    { nested object }
    if SameText(Copy(L, 1, 7), 'object ') or SameText(Copy(L, 1, 10), 'inherited ') then
    begin
      L := Trim(Copy(L, Pos(' ', L) + 1, MaxInt));
      P := Pos(':', L);
      if P > 0 then
      begin
        ChildName := Trim(Copy(L, 1, P - 1));
        ChildType := Trim(Copy(L, P + 1, MaxInt));
      end
      else
      begin
        ChildName := '';
        ChildType := L;
      end;
      { keep only the leading identifier of the type name, so a trailing
        comment or attribute (e.g. "TButton // note") still resolves }
      if Pos(' ', ChildType) > 0 then ChildType := Copy(ChildType, 1, Pos(' ', ChildType) - 1);
      if Pos(#9, ChildType) > 0 then ChildType := Copy(ChildType, 1, Pos(#9, ChildType) - 1);

      Child := CreateControlByType(ChildType, Form);
      if Child = nil then
      begin
        { unsupported component: skip its whole block gracefully }
        Child := TControl.Create(Form);
        Child.Visible := False;
        Child.Name := ChildName;
        ParseObjectBody(Child, nil);
        Child.Free;
        Continue;
      end;

      Child.Name := ChildName;
      if Container <> nil then
        Child.Parent := Container;

      { wire the published form field: Button1: TButton; }
      if ChildName <> '' then
      begin
        FieldPtr := Form.FieldAddress(ChildName);
        if FieldPtr <> nil then
          TControl(FieldPtr^) := Child;
      end;

      if Child is TWinControl then
        ParseObjectBody(Child, TWinControl(Child))
      else
        ParseObjectBody(Child, nil);
      Continue;
    end;

    { property assignment }
    P := Pos('=', L);
    if P > 0 then
    begin
      PropName := Trim(Copy(L, 1, P - 1));
      { ReadValue consumes extra Lines for multi-line values; Index already
        points at the line after this one, which is where continuations live }
      Dec(Index);
      RawVal := ReadValue(Copy(L, P + 1, MaxInt));
      Inc(Index);
      Target.SetProp(PropName, RawVal);
    end;
  end;
end;

function DFMRootType(const FileName: string): string;
var
  F: TextFile;
  L: string;
  P: Integer;
begin
  Result := '';
  AssignFile(F, FileName);
  {$I-} Reset(F); {$I+}
  if IOResult <> 0 then Exit;
  if not Eof(F) then
  begin
    ReadLn(F, L);
    L := Trim(L);
    P := Pos(':', L);
    if (P > 0) and SameText(Copy(L, 1, 7), 'object ') then
      Result := Trim(Copy(L, P + 1, MaxInt));
  end;
  CloseFile(F);
end;

procedure LoadFormFromDFM(Form: TForm);
var
  SR: TSearchRec;
  Dir, DFMFile: string;
  Reader: TDFMReader;
begin
  Dir := ExtractFilePath(ParamStr(0));
  DFMFile := '';
  if FindFirst(Dir + '*.dfm', faAnyFile, SR) = 0 then
  begin
    repeat
      if SameText(DFMRootType(Dir + SR.Name), Form.ClassName) then
      begin
        DFMFile := Dir + SR.Name;
        Break;
      end;
    until FindNext(SR) <> 0;
    FindClose(SR);
  end;
  if DFMFile = '' then Exit;

  Reader := TDFMReader.Create;
  try
    Reader.Lines := TStringList.Create;
    Reader.Lines.LoadFromFile(DFMFile);
    Reader.Form := Form;
    Reader.Index := 1; { line 0 is "object Form1: TForm1" }
    DFMEventOwner := Form;
    try
      Reader.ParseObjectBody(Form, Form);
    finally
      DFMEventOwner := nil;
    end;
    Reader.Lines.Free;
    Form.FDFMLoaded := True;
  finally
    Reader.Free;
  end;
end;

{ ---------- TForm ---------- }

constructor TForm.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FCaption := ClassName;
  FWidth := 480;
  FHeight := 360;
  FClientWidth := 0;
  FClientHeight := 0;
  LoadFormFromDFM(Self);
  CreateHandle(0, 0, 0);
  DoCreate;
end;

procedure TForm.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'ClientWidth') then
    FClientWidth := StrToIntDef(RawValue, 0)
  else if SameText(PropName, 'ClientHeight') then
    FClientHeight := StrToIntDef(RawValue, 0)
  else
    inherited SetProp(PropName, RawValue);
end;

procedure TForm.SetEventProp(const PropName, MethodName: string);
var
  M: TMethod;
begin
  if SameText(PropName, 'OnCreate') then
  begin
    M.Code := MethodAddress(MethodName);
    M.Data := Self;
    if M.Code <> nil then
      FOnCreate := TNotifyEvent(M);
  end
  else
    inherited SetEventProp(PropName, MethodName);
end;

procedure TForm.CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer);
var
  R: TRect;
  Style: DWORD;
  W, H: Integer;
begin
  EnsureFormClass;
  Style := WS_OVERLAPPEDWINDOW;
  if FClientWidth > 0 then
  begin
    R := Rect(0, 0, FClientWidth, FClientHeight);
    AdjustWindowRect(R, Style, False);
    W := R.Right - R.Left;
    H := R.Bottom - R.Top;
  end
  else
  begin
    W := FWidth;
    H := FHeight;
  end;
  FHandle := CreateWindowEx(0, FormClassName, PChar(FCaption), Style,
    CW_USEDEFAULT, CW_USEDEFAULT, W, H, 0, 0, hInstance, nil);
  SetWindowLong(FHandle, GWL_USERDATA, Longint(PtrInt(Self)));
  CreateChildHandles(FHandle, 0, 0);
end;

procedure TForm.Show;
begin
  ShowWindow(FHandle, SW_SHOW);
  UpdateWindow(FHandle);
end;

procedure TForm.Close;
begin
  SendMessage(FHandle, WM_CLOSE, 0, 0);
end;

procedure TForm.DoCreate;
begin
  if Assigned(FOnCreate) then FOnCreate(Self);
end;

{ ---------- TApplication ---------- }

procedure TApplication.Initialize;
begin
  { nothing needed; present for Delphi source compatibility }
end;

procedure TApplication.CreateForm(InstanceClass: TFormClass; var Reference);
var
  F: TForm;
begin
  F := InstanceClass.Create(nil);
  TForm(Reference) := F;
  if FMainForm = nil then
    FMainForm := F;
end;

procedure TApplication.Run;
var
  M: TMsg;
  Active: HWND;
begin
  if FMainForm <> nil then
    FMainForm.Show;
  while GetMessage(M, 0, 0, 0) do
  begin
    Active := GetActiveWindow;
    if (Active = 0) or not IsDialogMessage(Active, M) then
    begin
      TranslateMessage(M);
      DispatchMessage(M);
    end;
  end;
end;

initialization
  Application := TApplication.Create;

finalization
  Application.Free;

end.
