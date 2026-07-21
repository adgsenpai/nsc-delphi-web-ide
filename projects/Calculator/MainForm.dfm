object Form1: TForm1
  Caption = 'NSC Calculator'
  ClientWidth = 320
  ClientHeight = 220
  object LabelResult: TLabel
    Left = 20
    Top = 20
    Width = 200
    Height = 20
    Caption = 'Result:'
  end
  object EditA: TEdit
    Left = 20
    Top = 50
    Width = 120
    Height = 24
    Text = 0
  end
  object EditB: TEdit
    Left = 160
    Top = 50
    Width = 120
    Height = 24
    Text = 0
  end
  object ButtonAdd: TButton
    Left = 25
    Top = 103
    Width = 120
    Height = 32
    Caption = 'Add'
    OnClick = ButtonAddClick
  end
  object ButtonClear: TButton
    Left = 160
    Top = 100
    Width = 120
    Height = 32
    Caption = 'Clear'
    OnClick = ButtonClearClick
  end
  object ButtonSubtract: TButton // New button
    Left = 25
    Top = 146
    Width = 120
    Height = 32
    Caption = 'Subtract'
    OnClick = ButtonSubtractClick
  end
end