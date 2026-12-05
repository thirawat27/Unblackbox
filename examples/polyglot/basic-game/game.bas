'$INCLUDE: 'gfx.bi'
DECLARE SUB DrawBoard ()
CALL DrawBoard
END

SUB DrawBoard
    PRINT "board"
END SUB

FUNCTION Score% (x AS INTEGER)
    Score% = x * 10
END FUNCTION
