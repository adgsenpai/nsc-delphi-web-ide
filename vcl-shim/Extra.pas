{
  NSC Delphi Web IDE - mini VCL shim
  Extra: additional visual controls (progress bar, track bar, date picker,
  image/shape placeholders, bit/speed buttons, radio group, scroll bar,
  status bar) and non-visual components (timer + ADO database placeholders).

  The non-visual components exist so that forms designed with database or timer
  components still compile and run - they create no window and ignore their
  properties. Actual Access/MDB access in this platform is provided by the IDE's
  Database Explorer screen, not by the compiled program.
}
unit Extra;

{$MODE DELPHI}
{$H+}

interface

uses Windows, Messages, CommCtrl, Classes, SysUtils, Controls, StdCtrls;

type
  { A component that has no window handle (Delphi non-visual component). }
  TNonVisual = class(TControl)
  public
    procedure CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer); override;
  end;

  TTimer = class(TNonVisual);
  TADOConnection = class(TNonVisual);
  TADOTable = class(TNonVisual);
  TADOQuery = class(TNonVisual);
  TDataSource = class(TNonVisual);

  TBitBtn = class(TButton);
  TSpeedButton = class(TButton);

  TImage = class(TControl)   { simplified placeholder image control }
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
  end;

  TShape = class(TControl)   { simplified placeholder shape control }
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
  end;

  TProgressBar = class(TControl)
  private
    FPosition, FMin, FMax: Integer;
  protected
    function WinClassName: string; override;
    procedure HandleCreated; override;
  public
    constructor Create(AOwner: TComponent); override;
    procedure SetProp(const PropName, RawValue: string); override;
  end;

  TTrackBar = class(TControl)
  private
    FPosition, FMin, FMax: Integer;
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    procedure HandleCreated; override;
  public
    constructor Create(AOwner: TComponent); override;
    procedure SetProp(const PropName, RawValue: string); override;
  end;

  TScrollBar = class(TControl)
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
  end;

  TDateTimePicker = class(TControl)
  protected
    function WinClassName: string; override;
  end;

  TStatusBar = class(TControl)
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
  public
    procedure SetProp(const PropName, RawValue: string); override;
  end;

  TRadioGroup = class(TGroupBox)
  public
    procedure SetProp(const PropName, RawValue: string); override;
  end;

implementation

{ TNonVisual }

procedure TNonVisual.CreateHandle(ParentWnd: HWND; OffsetX, OffsetY: Integer);
begin
  { deliberately no window }
end;

{ TImageBox / TShapeBox }

function TImage.WinClassName: string; begin Result := 'STATIC'; end;
function TImage.WinStyle: DWORD; begin Result := SS_ETCHEDFRAME; end;

function TShape.WinClassName: string; begin Result := 'STATIC'; end;
function TShape.WinStyle: DWORD; begin Result := SS_ETCHEDFRAME; end;

{ TProgressBar }

constructor TProgressBar.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FMin := 0; FMax := 100; FPosition := 0;
  FWidth := 150; FHeight := 17;
end;

function TProgressBar.WinClassName: string; begin Result := PROGRESS_CLASS; end;

procedure TProgressBar.HandleCreated;
begin
  inherited HandleCreated;
  SendMessage(FHandle, PBM_SETRANGE32, FMin, FMax);
  SendMessage(FHandle, PBM_SETPOS, FPosition, 0);
end;

procedure TProgressBar.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Position') then FPosition := StrToIntDef(RawValue, 0)
  else if SameText(PropName, 'Min') then FMin := StrToIntDef(RawValue, 0)
  else if SameText(PropName, 'Max') then FMax := StrToIntDef(RawValue, 100)
  else inherited SetProp(PropName, RawValue);
end;

{ TTrackBar }

constructor TTrackBar.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FMin := 0; FMax := 10; FPosition := 0;
  FWidth := 150; FHeight := 30;
end;

function TTrackBar.WinClassName: string; begin Result := TRACKBAR_CLASS; end;
function TTrackBar.WinStyle: DWORD; begin Result := TBS_HORZ or TBS_AUTOTICKS; end;

procedure TTrackBar.HandleCreated;
begin
  inherited HandleCreated;
  SendMessage(FHandle, TBM_SETRANGE, WPARAM(1), MAKELONG(FMin, FMax));
  SendMessage(FHandle, TBM_SETPOS, WPARAM(1), FPosition);
end;

procedure TTrackBar.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'Position') then FPosition := StrToIntDef(RawValue, 0)
  else if SameText(PropName, 'Min') then FMin := StrToIntDef(RawValue, 0)
  else if SameText(PropName, 'Max') then FMax := StrToIntDef(RawValue, 10)
  else inherited SetProp(PropName, RawValue);
end;

{ TScrollBar }

function TScrollBar.WinClassName: string; begin Result := 'SCROLLBAR'; end;
function TScrollBar.WinStyle: DWORD; begin Result := SBS_HORZ; end;

{ TDateTimePicker }

function TDateTimePicker.WinClassName: string; begin Result := DATETIMEPICK_CLASS; end;

{ TStatusBar }

function TStatusBar.WinClassName: string; begin Result := STATUSCLASSNAME; end;
function TStatusBar.WinStyle: DWORD; begin Result := SBARS_SIZEGRIP; end;

procedure TStatusBar.SetProp(const PropName, RawValue: string);
begin
  if SameText(PropName, 'SimpleText') then
  begin
    FCaption := RawValue;
    if FHandle <> 0 then SendMessage(FHandle, SB_SETTEXT, 255, LPARAM(PChar(RawValue)));
  end
  else inherited SetProp(PropName, RawValue);
end;

{ TRadioGroup }

procedure TRadioGroup.SetProp(const PropName, RawValue: string);
begin
  { Items.Strings / ItemIndex are accepted but not expanded into child radios. }
  if SameText(PropName, 'Items.Strings') or SameText(PropName, 'ItemIndex') then
    { ignore }
  else inherited SetProp(PropName, RawValue);
end;

var
  icc: TInitCommonControlsEx;

initialization
  icc.dwSize := SizeOf(icc);
  icc.dwICC := ICC_WIN95_CLASSES or ICC_DATE_CLASSES;
  InitCommonControlsEx(icc);

  RegisterControlType('TTimer', TTimer);
  RegisterControlType('TADOConnection', TADOConnection);
  RegisterControlType('TADOTable', TADOTable);
  RegisterControlType('TADOQuery', TADOQuery);
  RegisterControlType('TDataSource', TDataSource);
  RegisterControlType('TBitBtn', TBitBtn);
  RegisterControlType('TSpeedButton', TSpeedButton);
  RegisterControlType('TImage', TImage);
  RegisterControlType('TShape', TShape);
  RegisterControlType('TProgressBar', TProgressBar);
  RegisterControlType('TTrackBar', TTrackBar);
  RegisterControlType('TScrollBar', TScrollBar);
  RegisterControlType('TDateTimePicker', TDateTimePicker);
  RegisterControlType('TStatusBar', TStatusBar);
  RegisterControlType('TRadioGroup', TRadioGroup);

end.
