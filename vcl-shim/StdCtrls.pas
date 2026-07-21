{
  NSC Delphi Web IDE - mini VCL shim
  StdCtrls: TLabel, TButton, TEdit, TMemo, TCheckBox, TRadioButton,
  TComboBox, TListBox, TGroupBox on raw Win32 controls.
}
unit StdCtrls;

{$MODE DELPHI}
{$H+}

interface

uses Windows, Messages, Classes, SysUtils, Controls;

const
  { WM_COMMAND notification codes }
  NC_BN_CLICKED   = 0;
  NC_EN_CHANGE    = $0300;
  NC_CBN_SELCHANGE = 1;
  NC_CBN_EDITCHANGE = 5;
  NC_LBN_SELCHANGE = 1;

type
  TShimStringsKind = (skMemo, skCombo, skList);

  { Minimal TStrings-style wrapper over the underlying Win32 control content. }
  TShimStrings = class
  private
    FOwner: TControl;
    FKind: TShimStringsKind;
    FPending: TStringList;   { items added before the window handle exists }
    function AddMsg: UINT;
    function ResetMsg: UINT;
    function CountMsg: UINT;
    function GetCount: Integer;
    function GetItem(Index: Integer): string;
    function GetText: string;
    procedure SetText(const Value: string);
  public
    constructor Create(AOwner: TControl; AKind: TShimStringsKind);
    destructor Destroy; override;
    procedure Add(const S: string);
    procedure Clear;
    procedure Delete(Index: Integer);
    procedure FlushPending;
    property Count: Integer read GetCount;
    property Strings[Index: Integer]: string read GetItem; default;
    property Text: string read GetText write SetText;
  end;

  TLabel = class(TControl)
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
  public
    constructor Create(AOwner: TComponent); override;
  end;

  TButton = class(TControl)
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
  public
    procedure HandleCommand(NotifyCode: Word); override;
  end;

  TEdit = class(TControl)
  private
    FReadOnly: Boolean;
    FPasswordChar: Char;
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    function WinExStyle: DWORD; override;
  public
    procedure SetProp(const PropName, RawValue: string); override;
    procedure HandleCommand(NotifyCode: Word); override;
    procedure Clear;
    property Text: string read GetCaption write SetCaption;
  end;

  TMemo = class(TControl)
  private
    FLines: TShimStrings;
    FReadOnly: Boolean;
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    function WinExStyle: DWORD; override;
  public
    constructor Create(AOwner: TComponent); override;
    destructor Destroy; override;
    procedure SetProp(const PropName, RawValue: string); override;
    procedure HandleCommand(NotifyCode: Word); override;
    procedure Clear;
    property Lines: TShimStrings read FLines;
    property Text: string read GetCaption write SetCaption;
  end;

  TCheckBox = class(TControl)
  private
    FChecked: Boolean;
    function GetChecked: Boolean;
    procedure SetChecked(Value: Boolean);
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    procedure HandleCreated; override;
  public
    procedure SetProp(const PropName, RawValue: string); override;
    procedure HandleCommand(NotifyCode: Word); override;
    property Checked: Boolean read GetChecked write SetChecked;
  end;

  TRadioButton = class(TCheckBox)
  protected
    function WinStyle: DWORD; override;
  end;

  TComboBox = class(TControl)
  private
    FItems: TShimStrings;
    FItemIndex: Integer;
    function GetItemIndex: Integer;
    procedure SetItemIndex(Value: Integer);
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    procedure HandleCreated; override;
  public
    constructor Create(AOwner: TComponent); override;
    destructor Destroy; override;
    procedure CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer); override;
    procedure SetProp(const PropName, RawValue: string); override;
    procedure HandleCommand(NotifyCode: Word); override;
    property Items: TShimStrings read FItems;
    property ItemIndex: Integer read GetItemIndex write SetItemIndex;
    property Text: string read GetCaption write SetCaption;
  end;

  TListBox = class(TControl)
  private
    FItems: TShimStrings;
    function GetItemIndex: Integer;
    procedure SetItemIndex(Value: Integer);
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    function WinExStyle: DWORD; override;
    procedure HandleCreated; override;
  public
    constructor Create(AOwner: TComponent); override;
    destructor Destroy; override;
    procedure SetProp(const PropName, RawValue: string); override;
    procedure HandleCommand(NotifyCode: Word); override;
    property Items: TShimStrings read FItems;
    property ItemIndex: Integer read GetItemIndex write SetItemIndex;
  end;

  TGroupBox = class(TWinControl)
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    function ClientOffsetX: Integer; override;
    function ClientOffsetY: Integer; override;
  public
    constructor Create(AOwner: TComponent); override;
  end;

implementation

function IfThen(Cond: Boolean; A, B: Integer): Integer;
begin
  if Cond then Result := A else Result := B;
end;

{ TShimStrings }

constructor TShimStrings.Create(AOwner: TControl; AKind: TShimStringsKind);
begin
  inherited Create;
  FOwner := AOwner;
  FKind := AKind;
  FPending := TStringList.Create;
end;

destructor TShimStrings.Destroy;
begin
  FPending.Free;
  inherited Destroy;
end;

function TShimStrings.AddMsg: UINT;
begin
  if FKind = skCombo then Result := CB_ADDSTRING else Result := LB_ADDSTRING;
end;

function TShimStrings.ResetMsg: UINT;
begin
  if FKind = skCombo then Result := CB_RESETCONTENT else Result := LB_RESETCONTENT;
end;

function TShimStrings.CountMsg: UINT;
begin
  if FKind = skCombo then Result := CB_GETCOUNT else Result := LB_GETCOUNT;
end;

procedure TShimStrings.Add(const S: string);
begin
  if FOwner.Handle = 0 then
  begin
    FPending.Add(S);
    Exit;
  end;
  case FKind of
    skMemo:
      begin
        { append a line to the memo }
        SendMessage(FOwner.Handle, EM_SETSEL, WPARAM(-1), LPARAM(-1));
        if GetWindowTextLength(FOwner.Handle) > 0 then
          SendMessage(FOwner.Handle, EM_REPLACESEL, 0, LPARAM(PChar(#13#10 + S)))
        else
          SendMessage(FOwner.Handle, EM_REPLACESEL, 0, LPARAM(PChar(S)));
      end;
    skCombo, skList:
      SendMessage(FOwner.Handle, AddMsg, 0, LPARAM(PChar(S)));
  end;
end;

procedure TShimStrings.Clear;
begin
  FPending.Clear;
  if FOwner.Handle = 0 then Exit;
  if FKind = skMemo then
    SetWindowText(FOwner.Handle, '')
  else
    SendMessage(FOwner.Handle, ResetMsg, 0, 0);
end;

procedure TShimStrings.Delete(Index: Integer);
begin
  if FOwner.Handle = 0 then Exit;
  if FKind = skCombo then
    SendMessage(FOwner.Handle, CB_DELETESTRING, Index, 0)
  else if FKind = skList then
    SendMessage(FOwner.Handle, LB_DELETESTRING, Index, 0);
end;

procedure TShimStrings.FlushPending;
var
  i: Integer;
begin
  for i := 0 to FPending.Count - 1 do
    case FKind of
      skMemo: Add(FPending[i]);
      skCombo, skList:
        SendMessage(FOwner.Handle, AddMsg, 0, LPARAM(PChar(FPending[i])));
    end;
  FPending.Clear;
end;

function TShimStrings.GetCount: Integer;
var
  SL: TStringList;
begin
  if FOwner.Handle = 0 then Exit(FPending.Count);
  if FKind = skMemo then
  begin
    SL := TStringList.Create;
    try
      SL.Text := FOwner.Caption;
      Result := SL.Count;
    finally
      SL.Free;
    end;
  end
  else
    Result := SendMessage(FOwner.Handle, CountMsg, 0, 0);
end;

function TShimStrings.GetItem(Index: Integer): string;
var
  SL: TStringList;
  Len: Integer;
  GetTextMsg: UINT;
begin
  Result := '';
  if FOwner.Handle = 0 then
  begin
    if (Index >= 0) and (Index < FPending.Count) then Result := FPending[Index];
    Exit;
  end;
  if FKind = skMemo then
  begin
    SL := TStringList.Create;
    try
      SL.Text := FOwner.Caption;
      if (Index >= 0) and (Index < SL.Count) then Result := SL[Index];
    finally
      SL.Free;
    end;
  end
  else
  begin
    if FKind = skCombo then GetTextMsg := CB_GETLBTEXT else GetTextMsg := LB_GETTEXT;
    Len := SendMessage(FOwner.Handle,
      UINT(IfThen(FKind = skCombo, CB_GETLBTEXTLEN, LB_GETTEXTLEN)), Index, 0);
    if Len > 0 then
    begin
      SetLength(Result, Len);
      SendMessage(FOwner.Handle, GetTextMsg, Index, LPARAM(PChar(Result)));
    end;
  end;
end;

function TShimStrings.GetText: string;
begin
  Result := FOwner.Caption;
end;

procedure TShimStrings.SetText(const Value: string);
begin
  if FKind = skMemo then
    FOwner.Caption := Value;
end;

{ TLabel }

constructor TLabel.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FTabStop := False;
  FHeight := 15;
end;

function TLabel.WinClassName: string;
begin
  Result := 'STATIC';
end;

function TLabel.WinStyle: DWORD;
begin
  Result := SS_LEFT;
end;

{ TButton }

function TButton.WinClassName: string;
begin
  Result := 'BUTTON';
end;

function TButton.WinStyle: DWORD;
begin
  Result := BS_PUSHBUTTON;
end;

procedure TButton.HandleCommand(NotifyCode: Word);
begin
  if NotifyCode = NC_BN_CLICKED then Click;
end;

{ TEdit }

function TEdit.WinClassName: string;
begin
  Result := 'EDIT';
end;

function TEdit.WinStyle: DWORD;
begin
  Result := ES_AUTOHSCROLL;
  if FReadOnly then Result := Result or ES_READONLY;
  if FPasswordChar <> #0 then Result := Result or ES_PASSWORD;
end;

function TEdit.WinExStyle: DWORD;
begin
  Result := WS_EX_CLIENTEDGE;
end;

procedure TEdit.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Text') then SetCaption(RawValue)
  else if SameText(PropName, 'ReadOnly') then FReadOnly := SameText(RawValue, 'True')
  else if SameText(PropName, 'PasswordChar') and (RawValue <> '') then FPasswordChar := RawValue[1]
  else inherited SetProp(PropName, RawValue);
end;

procedure TEdit.HandleCommand(NotifyCode: Word);
begin
  if NotifyCode = NC_EN_CHANGE then Change;
end;

procedure TEdit.Clear;
begin
  SetCaption('');
end;

{ TMemo }

constructor TMemo.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FLines := TShimStrings.Create(Self, skMemo);
  FWidth := 185;
  FHeight := 89;
end;

destructor TMemo.Destroy;
begin
  FLines.Free;
  inherited Destroy;
end;

function TMemo.WinClassName: string;
begin
  Result := 'EDIT';
end;

function TMemo.WinStyle: DWORD;
begin
  Result := ES_MULTILINE or ES_WANTRETURN or ES_AUTOVSCROLL or WS_VSCROLL;
  if FReadOnly then Result := Result or ES_READONLY;
end;

function TMemo.WinExStyle: DWORD;
begin
  Result := WS_EX_CLIENTEDGE;
end;

procedure TMemo.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Lines.Strings') then SetCaption(RawValue)
  else if SameText(PropName, 'ReadOnly') then FReadOnly := SameText(RawValue, 'True')
  else if SameText(PropName, 'ScrollBars') then { ignored }
  else inherited SetProp(PropName, RawValue);
end;

procedure TMemo.HandleCommand(NotifyCode: Word);
begin
  if NotifyCode = NC_EN_CHANGE then Change;
end;

procedure TMemo.Clear;
begin
  SetCaption('');
end;

{ TCheckBox }

function TCheckBox.WinClassName: string;
begin
  Result := 'BUTTON';
end;

function TCheckBox.WinStyle: DWORD;
begin
  Result := BS_AUTOCHECKBOX;
end;

procedure TCheckBox.HandleCreated;
begin
  inherited HandleCreated;
  if FChecked then
    SendMessage(FHandle, BM_SETCHECK, BST_CHECKED, 0);
end;

function TCheckBox.GetChecked: Boolean;
begin
  if FHandle <> 0 then
    Result := SendMessage(FHandle, BM_GETCHECK, 0, 0) = BST_CHECKED
  else
    Result := FChecked;
end;

procedure TCheckBox.SetChecked(Value: Boolean);
begin
  FChecked := Value;
  if FHandle <> 0 then
    SendMessage(FHandle, BM_SETCHECK, LPARAM(IfThen(Value, BST_CHECKED, BST_UNCHECKED)), 0);
end;

procedure TCheckBox.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Checked') then FChecked := SameText(RawValue, 'True')
  else inherited SetProp(PropName, RawValue);
end;

procedure TCheckBox.HandleCommand(NotifyCode: Word);
begin
  if NotifyCode = NC_BN_CLICKED then
  begin
    Click;
    Change;
  end;
end;

{ TRadioButton }

function TRadioButton.WinStyle: DWORD;
begin
  Result := BS_AUTORADIOBUTTON;
end;

{ TComboBox }

constructor TComboBox.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FItems := TShimStrings.Create(Self, skCombo);
  FItemIndex := -1;
  FWidth := 145;
  FHeight := 21;
end;

destructor TComboBox.Destroy;
begin
  FItems.Free;
  inherited Destroy;
end;

function TComboBox.WinClassName: string;
begin
  Result := 'COMBOBOX';
end;

function TComboBox.WinStyle: DWORD;
begin
  Result := CBS_DROPDOWN or CBS_HASSTRINGS or WS_VSCROLL;
end;

procedure TComboBox.CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer);
var
  SavedHeight: Integer;
begin
  { the Win32 combobox "height" includes the dropdown list }
  SavedHeight := FHeight;
  FHeight := SavedHeight + 160;
  inherited CreateHandle(ParentWnd, OffsetX, OffsetY);
  FHeight := SavedHeight;
end;

procedure TComboBox.HandleCreated;
begin
  inherited HandleCreated;
  FItems.FlushPending;
  if FItemIndex >= 0 then
    SendMessage(FHandle, CB_SETCURSEL, FItemIndex, 0);
  if FCaption <> '' then
    SetWindowText(FHandle, PChar(FCaption));
end;

function TComboBox.GetItemIndex: Integer;
begin
  if FHandle <> 0 then
    Result := SendMessage(FHandle, CB_GETCURSEL, 0, 0)
  else
    Result := FItemIndex;
end;

procedure TComboBox.SetItemIndex(Value: Integer);
begin
  FItemIndex := Value;
  if FHandle <> 0 then
    SendMessage(FHandle, CB_SETCURSEL, Value, 0);
end;

procedure TComboBox.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Items.Strings') then FItems.FPending.Text := RawValue
  else if SameText(PropName, 'ItemIndex') then FItemIndex := StrToIntDef(RawValue, -1)
  else if SameText(PropName, 'Text') then SetCaption(RawValue)
  else inherited SetProp(PropName, RawValue);
end;

procedure TComboBox.HandleCommand(NotifyCode: Word);
begin
  if NotifyCode in [NC_CBN_SELCHANGE, NC_CBN_EDITCHANGE] then
  begin
    Change;
    if NotifyCode = NC_CBN_SELCHANGE then Click;
  end;
end;

{ TListBox }

constructor TListBox.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FItems := TShimStrings.Create(Self, skList);
  FWidth := 121;
  FHeight := 97;
end;

destructor TListBox.Destroy;
begin
  FItems.Free;
  inherited Destroy;
end;

function TListBox.WinClassName: string;
begin
  Result := 'LISTBOX';
end;

function TListBox.WinStyle: DWORD;
begin
  Result := LBS_NOTIFY or WS_VSCROLL;
end;

function TListBox.WinExStyle: DWORD;
begin
  Result := WS_EX_CLIENTEDGE;
end;

procedure TListBox.HandleCreated;
begin
  inherited HandleCreated;
  FItems.FlushPending;
end;

function TListBox.GetItemIndex: Integer;
begin
  if FHandle <> 0 then
    Result := SendMessage(FHandle, LB_GETCURSEL, 0, 0)
  else
    Result := -1;
end;

procedure TListBox.SetItemIndex(Value: Integer);
begin
  if FHandle <> 0 then
    SendMessage(FHandle, LB_SETCURSEL, Value, 0);
end;

procedure TListBox.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Items.Strings') then FItems.FPending.Text := RawValue
  else inherited SetProp(PropName, RawValue);
end;

procedure TListBox.HandleCommand(NotifyCode: Word);
begin
  if NotifyCode = NC_LBN_SELCHANGE then Click;
end;

{ TGroupBox }

constructor TGroupBox.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FTabStop := False;
  FWidth := 185;
  FHeight := 105;
end;

function TGroupBox.WinClassName: string;
begin
  Result := 'BUTTON';
end;

function TGroupBox.WinStyle: DWORD;
begin
  Result := BS_GROUPBOX;
end;

function TGroupBox.ClientOffsetX: Integer;
begin
  Result := 2;
end;

function TGroupBox.ClientOffsetY: Integer;
begin
  Result := 15;
end;

initialization
  RegisterControlType('TLabel', TLabel);
  RegisterControlType('TButton', TButton);
  RegisterControlType('TEdit', TEdit);
  RegisterControlType('TMemo', TMemo);
  RegisterControlType('TCheckBox', TCheckBox);
  RegisterControlType('TRadioButton', TRadioButton);
  RegisterControlType('TComboBox', TComboBox);
  RegisterControlType('TListBox', TListBox);
  RegisterControlType('TGroupBox', TGroupBox);

end.
