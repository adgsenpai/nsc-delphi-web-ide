{
  NSC Delphi Web IDE - mini VCL shim
  Controls: base control classes implemented on the raw Win32 API so that
  Delphi-style form applications compile to native .exe files with FPC.

  Design notes:
  - Every control's HWND is created as a direct child of the form window,
    with panel/groupbox nesting flattened into coordinate offsets. This keeps
    WM_COMMAND routing simple: all notifications arrive at the form.
  - DFM properties are applied through SetProp(name, value) string dispatch.
  - Event handlers (OnClick = Button1Click) are resolved at DFM load time via
    TObject.MethodAddress on the owning form, exactly like the real VCL.
}
unit Controls;

{$MODE DELPHI}
{$H+}

interface

uses Windows, Messages, Classes, SysUtils;

type
  TNotifyEvent = procedure(Sender: TObject) of object;

  TWinControl = class;

  TControl = class(TComponent)
  private
    FParent: TWinControl;
    procedure SetParent(AParent: TWinControl);
  protected
    FHandle: HWND;
    FLeft, FTop, FWidth, FHeight: Integer;
    FCaption: string;
    FEnabled: Boolean;
    FVisible: Boolean;
    FTabStop: Boolean;
    FOnClick: TNotifyEvent;
    FOnChange: TNotifyEvent;
    function WinClassName: string; virtual;
    function WinStyle: DWORD; virtual;
    function WinExStyle: DWORD; virtual;
    procedure HandleCreated; virtual;
    function GetCaption: string; virtual;
    procedure SetCaption(const Value: string); virtual;
    procedure SetEventProp(const PropName, MethodName: string); virtual;
  public
    constructor Create(AOwner: TComponent); override;
    { ParentWnd is always the form's HWND; OffsetX/Y accumulate panel nesting }
    procedure CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer); virtual;
    procedure SetProp(const PropName, RawValue: string); virtual;
    procedure HandleCommand(NotifyCode: Word); virtual;
    procedure Click; virtual;
    procedure Change; virtual;
    procedure SetFocus;
    property Handle: HWND read FHandle;
    property Parent: TWinControl read FParent write SetParent;
    property Caption: string read GetCaption write SetCaption;
    property Left: Integer read FLeft write FLeft;
    property Top: Integer read FTop write FTop;
    property Width: Integer read FWidth write FWidth;
    property Height: Integer read FHeight write FHeight;
    property Enabled: Boolean read FEnabled write FEnabled;
    property Visible: Boolean read FVisible write FVisible;
    property OnClick: TNotifyEvent read FOnClick write FOnClick;
    property OnChange: TNotifyEvent read FOnChange write FOnChange;
  end;

  TControlClass = class of TControl;

  { A control that can contain other controls (forms, panels, group boxes). }
  TWinControl = class(TControl)
  protected
    FControls: TList;
    { horizontal/vertical offset from this container's origin to its client area }
    function ClientOffsetX: Integer; virtual;
    function ClientOffsetY: Integer; virtual;
  public
    constructor Create(AOwner: TComponent); override;
    destructor Destroy; override;
    procedure CreateChildHandles(ParentWnd: HWND; OffsetX, OffsetY: Integer);
    function ControlCount: Integer;
    function GetControl(Index: Integer): TControl;
    property Controls[Index: Integer]: TControl read GetControl;
  end;

{ DFM support machinery }
procedure RegisterControlType(const TypeName: string; ClassRef: TControlClass);
function CreateControlByType(const TypeName: string; AOwner: TComponent): TControl;
function DefaultGuiFont: HFONT;

var
  { The form currently being loaded from a DFM; event names resolve against it. }
  DFMEventOwner: TObject = nil;

implementation

const
  { not exposed by FPC's Windows unit on all targets }
  CLEARTYPE_QUALITY = 5;

var
  RegNames: array of string;
  RegClasses: array of TControlClass;
  GFont: HFONT = 0;

procedure RegisterControlType(const TypeName: string; ClassRef: TControlClass);
var
  n: Integer;
begin
  n := Length(RegNames);
  SetLength(RegNames, n + 1);
  SetLength(RegClasses, n + 1);
  RegNames[n] := TypeName;
  RegClasses[n] := ClassRef;
end;

function CreateControlByType(const TypeName: string; AOwner: TComponent): TControl;
var
  i: Integer;
begin
  Result := nil;
  for i := 0 to High(RegNames) do
    if SameText(RegNames[i], TypeName) then
      Exit(RegClasses[i].Create(AOwner));
end;

function DefaultGuiFont: HFONT;
begin
  if GFont = 0 then
    GFont := CreateFont(-12, 0, 0, 0, FW_NORMAL, 0, 0, 0, DEFAULT_CHARSET,
      OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY,
      DEFAULT_PITCH, 'Segoe UI');
  Result := GFont;
end;

{ TControl }

constructor TControl.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FEnabled := True;
  FVisible := True;
  FTabStop := True;
  FWidth := 75;
  FHeight := 25;
end;

procedure TControl.SetParent(AParent: TWinControl);
begin
  FParent := AParent;
  if (AParent <> nil) and (AParent.FControls.IndexOf(Self) < 0) then
    AParent.FControls.Add(Self);
end;

function TControl.WinClassName: string;
begin
  Result := 'STATIC';
end;

function TControl.WinStyle: DWORD;
begin
  Result := 0;
end;

function TControl.WinExStyle: DWORD;
begin
  Result := 0;
end;

procedure TControl.HandleCreated;
begin
end;

function TControl.GetCaption: string;
var
  Len: Integer;
  Buf: array[0..4095] of Char;
begin
  if FHandle <> 0 then
  begin
    Len := GetWindowText(FHandle, Buf, SizeOf(Buf));
    SetString(Result, Buf, Len);
  end
  else
    Result := FCaption;
end;

procedure TControl.SetCaption(const Value: string);
begin
  FCaption := Value;
  if FHandle <> 0 then
    SetWindowText(FHandle, PChar(Value));
end;

procedure TControl.CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer);
var
  Style: DWORD;
begin
  Style := WS_CHILD or WinStyle;
  if FVisible then Style := Style or WS_VISIBLE;
  if FTabStop then Style := Style or WS_TABSTOP;
  FHandle := CreateWindowEx(WinExStyle, PChar(WinClassName), PChar(FCaption),
    Style, FLeft + OffsetX, FTop + OffsetY, FWidth, FHeight,
    ParentWnd, 0, hInstance, nil);
  SetWindowLong(FHandle, GWL_USERDATA, Longint(PtrInt(Self)));
  SendMessage(FHandle, WM_SETFONT, WPARAM(DefaultGuiFont), 1);
  if not FEnabled then
    EnableWindow(FHandle, False);
  HandleCreated;
end;

procedure TControl.SetEventProp(const PropName, MethodName: string);
var
  M: TMethod;
begin
  if DFMEventOwner = nil then Exit;
  M.Code := DFMEventOwner.MethodAddress(MethodName);
  M.Data := DFMEventOwner;
  if M.Code = nil then Exit;
  if SameText(PropName, 'OnClick') then
    FOnClick := TNotifyEvent(M)
  else if SameText(PropName, 'OnChange') then
    FOnChange := TNotifyEvent(M);
end;

procedure TControl.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Left') then FLeft := StrToIntDef(RawValue, FLeft)
  else if SameText(PropName, 'Top') then FTop := StrToIntDef(RawValue, FTop)
  else if SameText(PropName, 'Width') then FWidth := StrToIntDef(RawValue, FWidth)
  else if SameText(PropName, 'Height') then FHeight := StrToIntDef(RawValue, FHeight)
  else if SameText(PropName, 'Caption') then SetCaption(RawValue)
  else if SameText(PropName, 'Enabled') then FEnabled := SameText(RawValue, 'True')
  else if SameText(PropName, 'Visible') then FVisible := SameText(RawValue, 'True')
  else if SameText(PropName, 'TabStop') then FTabStop := SameText(RawValue, 'True')
  else if (Length(PropName) > 2) and SameText(Copy(PropName, 1, 2), 'On') then
    SetEventProp(PropName, RawValue);
  { unknown properties (fonts, colors, anchors, ...) are ignored on purpose }
end;

procedure TControl.HandleCommand(NotifyCode: Word);
begin
end;

procedure TControl.Click;
begin
  if Assigned(FOnClick) then FOnClick(Self);
end;

procedure TControl.Change;
begin
  if Assigned(FOnChange) then FOnChange(Self);
end;

procedure TControl.SetFocus;
begin
  if FHandle <> 0 then
    Windows.SetFocus(FHandle);
end;

{ TWinControl }

constructor TWinControl.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FControls := TList.Create;
end;

destructor TWinControl.Destroy;
begin
  FControls.Free;
  inherited Destroy;
end;

function TWinControl.ClientOffsetX: Integer;
begin
  Result := 0;
end;

function TWinControl.ClientOffsetY: Integer;
begin
  Result := 0;
end;

procedure TWinControl.CreateChildHandles(ParentWnd: HWND; OffsetX, OffsetY: Integer);
var
  i: Integer;
  C: TControl;
begin
  for i := 0 to FControls.Count - 1 do
  begin
    C := TControl(FControls[i]);
    C.CreateHandle(ParentWnd, OffsetX, OffsetY);
    if C is TWinControl then
      TWinControl(C).CreateChildHandles(ParentWnd,
        OffsetX + C.Left + TWinControl(C).ClientOffsetX,
        OffsetY + C.Top + TWinControl(C).ClientOffsetY);
  end;
end;

function TWinControl.ControlCount: Integer;
begin
  Result := FControls.Count;
end;

function TWinControl.GetControl(Index: Integer): TControl;
begin
  Result := TControl(FControls[Index]);
end;

end.
