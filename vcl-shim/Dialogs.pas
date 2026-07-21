{
  NSC Delphi Web IDE - mini VCL shim
  Dialogs: ShowMessage / MessageDlg wrappers over the Win32 MessageBox API.
}
unit Dialogs;

{$MODE DELPHI}
{$H+}

interface

uses Windows, SysUtils, Forms;

type
  TMsgDlgType = (mtWarning, mtError, mtInformation, mtConfirmation, mtCustom);
  TMsgDlgBtn = (mbYes, mbNo, mbOK, mbCancel);
  TMsgDlgButtons = set of TMsgDlgBtn;

const
  mrNone = 0;
  mrOk = 1;
  mrCancel = 2;
  mrYes = 6;
  mrNo = 7;

procedure ShowMessage(const Msg: string);
function MessageDlg(const Msg: string; DlgType: TMsgDlgType;
  Buttons: TMsgDlgButtons; HelpCtx: Longint): Integer;
function InputBox(const ACaption, APrompt, ADefault: string): string;

implementation

function ActiveWnd: HWND;
begin
  if (Application <> nil) and (Application.MainForm <> nil) then
    Result := Application.MainForm.Handle
  else
    Result := 0;
end;

procedure ShowMessage(const Msg: string);
begin
  MessageBox(ActiveWnd, PChar(Msg), 'Information', MB_OK or MB_ICONINFORMATION);
end;

function MessageDlg(const Msg: string; DlgType: TMsgDlgType;
  Buttons: TMsgDlgButtons; HelpCtx: Longint): Integer;
var
  Flags: UINT;
  Caption: string;
  R: Integer;
begin
  Flags := 0;
  case DlgType of
    mtWarning:      begin Flags := MB_ICONWARNING;     Caption := 'Warning'; end;
    mtError:        begin Flags := MB_ICONERROR;       Caption := 'Error'; end;
    mtInformation:  begin Flags := MB_ICONINFORMATION; Caption := 'Information'; end;
    mtConfirmation: begin Flags := MB_ICONQUESTION;    Caption := 'Confirm'; end;
  else
    Caption := 'Message';
  end;

  if (mbYes in Buttons) and (mbNo in Buttons) then
    Flags := Flags or MB_YESNO
  else if (mbOK in Buttons) and (mbCancel in Buttons) then
    Flags := Flags or MB_OKCANCEL
  else
    Flags := Flags or MB_OK;

  R := MessageBox(ActiveWnd, PChar(Msg), PChar(Caption), Flags);
  case R of
    IDOK:     Result := mrOk;
    IDCANCEL: Result := mrCancel;
    IDYES:    Result := mrYes;
    IDNO:     Result := mrNo;
  else
    Result := mrNone;
  end;
end;

function InputBox(const ACaption, APrompt, ADefault: string): string;
begin
  { Minimal shim: no interactive prompt UI, returns the default value. }
  Result := ADefault;
end;

end.
