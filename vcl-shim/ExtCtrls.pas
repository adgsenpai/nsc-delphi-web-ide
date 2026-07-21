{
  NSC Delphi Web IDE - mini VCL shim
  ExtCtrls: TPanel container control.
}
unit ExtCtrls;

{$MODE DELPHI}
{$H+}

interface

uses Windows, Classes, SysUtils, Controls;

type
  TPanel = class(TWinControl)
  protected
    function WinClassName: string; override;
    function WinStyle: DWORD; override;
    function WinExStyle: DWORD; override;
    procedure SetCaption(const Value: string); override;
  public
    constructor Create(AOwner: TComponent); override;
  end;

implementation

constructor TPanel.Create(AOwner: TComponent);
begin
  inherited Create(AOwner);
  FTabStop := False;
  FCaption := '';
  FWidth := 185;
  FHeight := 41;
end;

function TPanel.WinClassName: string;
begin
  Result := 'STATIC';
end;

function TPanel.WinStyle: DWORD;
begin
  Result := SS_CENTER or SS_CENTERIMAGE or WS_CLIPCHILDREN;
end;

function TPanel.WinExStyle: DWORD;
begin
  { raised/bevelled look approximating the default TPanel appearance }
  Result := WS_EX_CLIENTEDGE;
end;

procedure TPanel.SetCaption(const Value: string);
begin
  inherited SetCaption(Value);
end;

initialization
  RegisterControlType('TPanel', TPanel);

end.
