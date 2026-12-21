from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import TestSuite, TestCase, User
from app.schemas import TestSuiteCreate, TestSuiteOut, TestCaseCreate, TestCaseOut
from app.auth import get_current_user

router = APIRouter(prefix="/api/v1/test-suites", tags=["Test Case Management"])


@router.get("", response_model=List[TestSuiteOut])
def list_suites(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return (
        db.query(TestSuite)
        .options(joinedload(TestSuite.test_cases))
        .order_by(TestSuite.id.asc())
        .all()
    )


@router.post("", response_model=TestSuiteOut, status_code=status.HTTP_201_CREATED)
def create_suite(
    suite_in: TestSuiteCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    suite = TestSuite(
        name=suite_in.name,
        category=suite_in.category,
        benchmark_source=suite_in.benchmark_source,
        description=suite_in.description,
        is_builtin=False,
    )
    db.add(suite)
    db.flush()

    for tc_in in suite_in.test_cases:
        if db.query(TestCase).filter(TestCase.code == tc_in.code).first():
            raise HTTPException(status_code=400, detail=f"Test case code '{tc_in.code}' already exists.")
        db.add(TestCase(suite_id=suite.id, **tc_in.model_dump()))

    db.commit()
    db.refresh(suite)
    return suite


@router.post("/{suite_id}/cases", response_model=TestCaseOut, status_code=status.HTTP_201_CREATED)
def add_test_case(
    suite_id: int,
    tc_in: TestCaseCreate,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    suite = db.query(TestSuite).filter(TestSuite.id == suite_id).first()
    if not suite:
        raise HTTPException(status_code=404, detail="Test suite not found.")
    if db.query(TestCase).filter(TestCase.code == tc_in.code).first():
        raise HTTPException(status_code=400, detail=f"Test case code '{tc_in.code}' already exists.")

    tc = TestCase(suite_id=suite_id, **tc_in.model_dump())
    db.add(tc)
    db.commit()
    db.refresh(tc)
    return tc
